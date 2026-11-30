// 默认走同源代理，避免移动端把 127.0.0.1 解析为设备自身，
// 同时保证 Shiro 的会话 Cookie 能在登录后的请求中正常携带。
export const API_BASE_URL = '/api'
