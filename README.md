# SmartWMS Enterprise

Ứng dụng web mô phỏng phần mềm quản lý kho doanh nghiệp (Enterprise WMS) cho một kho pallet AS/RS 120 ô. Toàn bộ hàng hóa, đối tác và thông số là **dữ liệu giả định phục vụ học tập và minh họa**.

**Dùng ngay:** https://smartwms-enterprise.netlify.app, mở bằng trình duyệt trên máy tính hoặc điện thoại, không cần cài đặt hay đăng nhập.

![Màn hình SmartWMS](web/anh-chia-se.png)

## Chạy ứng dụng

Cần Node.js 20.19 trở lên (khuyến nghị bản 22).

```bash
npm install
npm run dev          # mở địa chỉ hiện ra trong cửa sổ lệnh, thường là http://localhost:5173
```

| Lệnh | Tác dụng |
|---|---|
| `npm run build` | Kiểm tra kiểu và đóng gói vào `dist/` |
| `npm run build:single` | Đóng gói thành một tệp `dist-single/index.html`, mở bằng trình duyệt là chạy, không cần mạng |
| `npm run build:web` | Đóng gói website vào `web/out/`: trang tĩnh và một hàm máy chủ giữ kho dùng chung |
| `npm test` | Kiểm thử nghiệp vụ (Vitest) |

Dữ liệu lưu trong `localStorage` của trình duyệt. Muốn về trạng thái ban đầu: **Quản lý › Danh mục và cài đặt › Sao lưu & khôi phục › Khôi phục dữ liệu mẫu**.

## Website

Netlify nối với kho mã này. Mỗi lần nhánh `main` có bản mới, Netlify đọc `netlify.toml`, tự dựng lại và đưa lên đúng địa chỉ cũ sau vài phút. Trang đang mở tự nhận bản mới khi không có ai thao tác.

## Giao diện

Menu có 5 mục: **Trang chủ** (việc cần làm trước), **Nhập kho**, **Xuất kho**, **Kho hàng** (sơ đồ, tồn kho, chuyển ô và khóa hàng, kiểm kê, cần cẩu) và **Quản lý** (số liệu, báo cáo và nhật ký, thiết bị và sự cố, chia chọn kiện hàng, danh mục). Mỗi phiếu nhập hoặc đơn xuất mở thành một màn hình, chỉ hiện bước đang làm.

## Quét mã bằng camera

Bấm **Quét mã**, bật camera rồi đưa nhãn vào khung. Đọc được mã QR và mã vạch Code 128. Nhãn in từ **Quét mã › In nhãn › Bộ nhãn cho buổi trình bày**, hoặc quét thẳng mã hiện trên màn hình máy tính. Máy quét cầm tay nối USB hoặc Bluetooth (kiểu gõ phím) cũng dùng được.

- Trình duyệt chỉ cho dùng camera khi trang mở qua `https`, `localhost` hoặc tệp trên máy. Không có camera thì bấm **Chụp ảnh nhãn** hoặc gõ mã.
- Điện thoại và máy tính dùng chung một kho (xem `src/store/sync.ts`):
  - Trên website: máy tính mở **Quét mã › Nối điện thoại**, điện thoại quét mã QR hiện ra là vào cùng kho, không cần đăng nhập.
  - Trong trang Claude: các máy của chủ trang, đăng nhập cùng tài khoản. Người khác mở link công khai thì có kho riêng trên máy mình.
  - Bản chạy từ tệp lưu riêng trên từng máy.
- Nơi đặt trang không cho dùng camera trực tiếp thì đóng gói với `CAMERA=0`, máy quét đọc mã từ ảnh chụp nhãn. Nơi không cho tải tệp thì bảng số liệu được chép sẵn để dán vào Excel.

## Kịch bản trình diễn khoảng 8 phút

1. **Trang chủ**: chỉ các ô lớn và mục *Nên làm trước*; bấm một dòng để nhảy tới đúng phiếu.
2. **Kho hàng › Sơ đồ**: bấm ô A-04-1 (hết hạn) xem chi tiết, mã QR và lý do khóa xuất; đổi màu theo nhóm ABC, mặt hàng, tải trọng.
3. **Nhập kho**: mở `ASN-2026-002`, nhận `PL-00067`; với `PL-00068` chọn *Có lỗi* rồi *Đinh nhô*, pallet này bị chuyển khỏi luồng cất kệ. Cất `PL-00067` vào ô gợi ý.
4. **Xuất kho**: mở `DO-2026-101`, bấm *So sánh FEFO với FIFO*, giữ hàng.
5. **Quét mã**: mở `DO-2026-102`, bấm *Quét mã pallet*, quét nhãn sai để thấy báo đỏ rồi quét 3 nhãn đúng. Cân, nhập biển số, xe rời bến.
6. **Quản lý › Thiết bị và sự cố**: bật *Mất kết nối WMS–WCS*, xem cảnh báo, chế độ dự phòng rồi đóng sự cố.
7. **Kho hàng › Kiểm kê**: đếm phiếu `CC-2026-01`, gửi duyệt, xem chênh lệch và bút toán `ADJUST`.
8. **Quản lý › Báo cáo và nhật ký**: đối chiếu mọi thao tác vừa làm, xuất CSV.

## Vai trò

| Vai trò | Được làm | Không được làm |
|---|---|---|
| Quản lý kho | Toàn bộ, gồm duyệt kiểm kê, xuất hủy, sửa danh mục | – |
| Thủ kho | Nhập, cất hàng, cấp phát, xuất bến, điều chuyển, tạm khóa QA | Mở khóa QA, xuất hủy, duyệt kiểm kê, sửa danh mục |
| Nhân viên soạn hàng | Lấy hàng, đóng gói, đếm kiểm kê | Lập phiếu, cấp phát, điều chuyển, xuất bến |
| Kiểm soát chất lượng QA | Kiểm nhận, tạm khóa và mở khóa QA | Cất hàng, xuất hàng, duyệt kiểm kê |

## Quy tắc và công thức

- Thời gian cần cẩu: `t_một_lượt = max(Δngang / v_ngang, Δcao / v_cao)`, `t_chu_kỳ = đi + gắp/đặt + về + gắp/đặt`. Mặc định khoang 1,4 m, tầng 1,8 m, 2,0 m/s ngang, 0,6 m/s nâng, 2,5 giây mỗi lần gắp hoặc đặt. Ví dụ A-05-2: `3,5 + 2,5 + 3,5 + 2,5 = 12,0 giây`.
- Gốc tọa độ (Home) là khoang 0, tầng 1. Mô phỏng một cần cẩu dùng chung cho mọi dãy và bỏ qua thời gian đổi lối đi, tăng tốc và giảm tốc.
- Hạn dùng: còn hạn từ 0 ngày trở lên, cận hạn khi còn không quá 30 ngày (sửa được), quá hạn thì khóa xuất tự động.
- Phân bổ luôn loại pallet hết hạn, tạm khóa QA, đã giữ cho đơn khác và chưa lên kệ. Thiếu hàng thì báo số pallet thiếu.
- Tồn chỉ đổi theo kiểm kê khi Quản lý kho bấm duyệt.
- Tệp CSV dùng UTF-8 có BOM, phân cách bằng dấu phẩy. Nếu Excel dồn dữ liệu vào một cột thì đổi sang dấu chấm phẩy ở **Quản lý › Danh mục và cài đặt › Tham số hệ thống**.

## Cấu trúc mã nguồn

```
src/
  types.ts            kiểu dữ liệu
  lib/                hàm thuần: công thức cần cẩu, quy tắc phân bổ và cất hàng, dữ liệu mẫu, mã QR/Code 128, CSV
  store/ops.ts        mọi nghiệp vụ làm thay đổi kho, mỗi hàm kiểm tra quyền và ghi nhật ký
  store/wms.ts        trạng thái chung và lưu trữ
  store/sync.ts       dùng chung một kho giữa điện thoại và máy tính
  store/room.ts       gọi máy chủ của website theo mã nối
  store/update.ts     trang đang mở tự đổi theo khi website có bản mới
  store/crane.ts      hàng đợi và hoạt ảnh cần cẩu
  store/iot.ts        số đo cảm biến mô phỏng
  lib/scan.ts         đọc mã QR và mã vạch từ hình camera
  components/         khung ứng dụng, camera, sơ đồ kệ, ngăn kéo chi tiết, phiếu in
  pages/              các màn hình
web/
  functions/kho.mjs   hàm máy chủ (Netlify Functions, dữ liệu trong Netlify Blobs)
  pack.mjs, zip.py    đóng gói website và tệp mã nguồn cho tải về
netlify.toml          cách Netlify dựng và phục vụ website
```

Các ràng buộc (không âm tồn, một pallet một đơn, một ô một pallet, không quá tải) được `checkInvariants` trong `store/ops.ts` kiểm tra sau mỗi giao dịch; vi phạm thì giao dịch bị hủy.
