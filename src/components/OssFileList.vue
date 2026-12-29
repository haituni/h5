<template>
  <div class="file-list">
    <span class="file-list__label">
      <FileText :size="14" />
      {{ loading ? '正在加载附件…' : files.length ? `附件（${files.length}）` : '无附件' }}
    </span>
    <a
      v-for="file in files"
      :key="file.id"
      class="file-item"
      :href="downloadUrl(file)"
      target="_blank"
      rel="noopener noreferrer"
    >
      <span class="file-item__name">{{ file.fileName }}（{{ formatSize(file.fileSize) }}）</span>
      <span class="file-item__action">下载</span>
    </a>
  </div>
</template>

<script setup>
import { FileText } from '@lucide/vue'
import { NOTICE_FILE_TABLE } from '@/services/api'
import { formatSize, useOssFiles } from '@/services/ossFiles'

defineProps({
  files: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false }
})

// 下载地址只依赖附件 id，与业务表名无关
const { downloadUrl } = useOssFiles(NOTICE_FILE_TABLE)
</script>

<style scoped>
.file-list { display: flex; flex-direction: column; gap: 8px; }
.file-list__label { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); font-size: 12px; }
.file-list__label svg { color: var(--primary); }
.file-item { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 6px; background: #fafbfd; color: inherit; font-size: 13px; text-decoration: none; }
.file-item__name { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file-item__action { flex: 0 0 auto; color: var(--primary); font-weight: 650; }
</style>
