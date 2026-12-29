// 附件管理（MinIO / SysOssFile）：已上传附件 + 待上传文件。保存业务记录拿到 id 后再上传新文件。
// 与 PC 端 useDiaryFiles / DlgSubmitDiary 的限制保持一致。
import { computed, ref } from 'vue'
import { API_BASE_URL, deleteOssFiles, getOssFiles, uploadFiles } from './api'
import { normalizeList } from './verify'
import { useNotifier } from './notifier'

export const DIARY_ALLOWED_EXTS = [
  'pdf',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  'wps', 'et', 'dps', 'wpt', 'ett', 'dpt',
  'zip', 'rar', '7z', 'tar', 'gz',
  'jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'tiff', 'tif',
  'mp4', 'avi', 'mov', 'mkv', 'wmv', 'flv', 'rmvb', 'm4v', 'webm'
]

export function formatSize(bytes) {
  if (!bytes) return '0 KB'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/**
 * @param {string} tableName SysOssFile.tableName（注意日志为小写蛇形 main_diary）
 * @param {{ allowedExts?: string[], maxCount?: number, maxSingleMb?: number, maxTotalMb?: number }} limits
 */
export function useOssFiles(tableName, { allowedExts = DIARY_ALLOWED_EXTS, maxCount = 5, maxSingleMb = 50, maxTotalMb = 100 } = {}) {
  const { showToast } = useNotifier()
  const existingFiles = ref([])
  const newFiles = ref([])
  const fileInputRef = ref(null)
  const acceptStr = allowedExts.map((ext) => `.${ext}`).join(',')
  const totalFileCount = computed(() => existingFiles.value.length + newFiles.value.length)
  const totalSize = computed(() => [...existingFiles.value, ...newFiles.value].reduce((sum, file) => sum + (Number(file.fileSize ?? file.size) || 0), 0))

  async function loadFiles(relationId) {
    if (!relationId) {
      existingFiles.value = []
      return
    }
    try {
      existingFiles.value = normalizeList(await getOssFiles(relationId, tableName))
        .map((file) => ({ id: file.id, fileName: file.fileName || '未知文件', fileSize: Number(file.fileSize) || 0 }))
    } catch {
      existingFiles.value = []
    }
  }

  /** 浏览器直接打开后端文件流地址（Content-Disposition: attachment），带登录 cookie。 */
  function downloadUrl(file) {
    return `${API_BASE_URL}/common/minio/download/${file.id}`
  }

  async function removeExisting(file) {
    try {
      await deleteOssFiles([file.id])
      existingFiles.value = existingFiles.value.filter((item) => item.id !== file.id)
      showToast('附件已删除', 'success')
    } catch (error) {
      showToast(error.message || '删除失败', 'error')
    }
  }

  function onFileChange(event) {
    const incoming = Array.from(event.target.files || [])
    event.target.value = ''
    for (const file of incoming) {
      const ext = (file.name || '').split('.').pop().toLowerCase()
      if (!allowedExts.includes(ext)) {
        showToast(`不支持 .${ext} 格式`, 'error')
        continue
      }
      if (file.size > maxSingleMb * 1024 * 1024) {
        showToast(`「${file.name}」超过 ${maxSingleMb}MB 限制`, 'error')
        continue
      }
      if (totalFileCount.value >= maxCount) {
        showToast(`最多 ${maxCount} 个文件`, 'error')
        break
      }
      if (totalSize.value + file.size > maxTotalMb * 1024 * 1024) {
        showToast(`所有文件总大小不超过 ${maxTotalMb}MB`, 'error')
        continue
      }
      if (existingFiles.value.some((item) => item.fileName === file.name) || newFiles.value.some((item) => item.name === file.name && item.size === file.size)) {
        showToast(`「${file.name}」已存在`, 'error')
        continue
      }
      newFiles.value.push({ name: file.name, size: file.size, raw: file })
    }
  }

  /** 把待上传文件挂到业务记录上，成功后清空待上传列表。 */
  async function uploadNew(relationId) {
    if (!newFiles.value.length || !relationId) return
    await uploadFiles(newFiles.value.map((file) => file.raw), relationId, tableName)
    newFiles.value = []
  }

  function resetFiles() {
    existingFiles.value = []
    newFiles.value = []
    if (fileInputRef.value) fileInputRef.value.value = ''
  }

  return { existingFiles, newFiles, fileInputRef, acceptStr, totalFileCount, totalSize, loadFiles, downloadUrl, removeExisting, onFileChange, uploadNew, resetFiles }
}
