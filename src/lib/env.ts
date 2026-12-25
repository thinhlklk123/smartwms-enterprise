/** Phần mềm chạy ở ba nơi: trong trang Claude, trên website của nhóm, hoặc mở từ tệp HTML trên máy. */
export interface Host { use(name: string): Promise<unknown> }
export const host = () => (window as unknown as { claude?: Host }).claude
export const inClaude = () => !!host()?.use
/** Bản nhiều tệp đặt trên website, có hàm máy chủ đi kèm. */
export const onWeb = () => __SITE__ && !inClaude() && /^https?:$/.test(location.protocol)
export const isPhone = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent)

declare const __BUILD__: string
declare const __WEB_LINK__: string
declare const __CLAUDE_LINK__: string
declare const __CAMERA__: boolean
declare const __SITE__: boolean
/** Mã của lần đóng gói này, dùng để trang đang mở biết website đã có bản mới. */
export const BUILD = __BUILD__
/** Địa chỉ website, để bản chạy từ tệp và bản trong Claude chỉ đường sang. */
export const WEB_LINK = __WEB_LINK__
/** Liên kết của bản trong Claude, chỉ bản đó mới dùng tới. */
export const CLAUDE_LINK = __CLAUDE_LINK__
/** Bản đặt ở link công khai của Claude không mở camera trực tiếp được, khi đó máy quét đọc mã từ ảnh chụp nhãn. */
export const LIVE_CAMERA = __CAMERA__
