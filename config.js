/* =========================================================
   CẤU HÌNH TRANG WEB BIO (Chỉnh sửa toàn bộ thông tin tại đây)
   ========================================================= */
window.BIO_CONFIG = {
  // 1. Ảnh bìa & nền động (dán đường dẫn file trong máy/project hoặc URL: .gif, .webp, .png, .jpg, .mp4, .webm)
  // Ví dụ: backgroundMedia: "assets/bg.gif" hoặc bannerMedia: "assets/banner.mp4"
  // Để "" nếu muốn dùng hiệu ứng canvas động mặc định
  media: {
    backgroundMedia: "pic/bg1.mp4",
    bannerMedia: "pic/banner3.mp4",
    bannerTitle: "N I I   :   W E L C O M E",
    bannerSubtitle: "Memories of fallen leaves",
  },

  // 2. Thông tin hồ sơ chính
  profile: {
    avatar: "pic/avt.png", // Đường dẫn ảnh đại diện (.png, .jpg, .gif, .webp) hoặc URL (để "" dùng ảnh mặc định)
    avatarFrame: "https://cdn.discordapp.com/media/v1/collectibles-shop/1574561354172338366/animated", // Đường dẫn ảnh/GIF viền Discord (Avatar Decoration) cho avatar chính (để "" nếu không dùng ảnh)
    discordBorder: true, // true: bật viền phát sáng phong cách Discord quanh avatar chính
    name: "nii",
    subtitle: "＞︿＜",
    initialViews: 3811,
    quote:
      "",
    location: "Viet Nam",
    socialLinks: {
      tiktok: "https://www.tiktok.com/@wzqty.06", // Để "" sẽ tự lấy link ở tiktokCard.url
      discord: "https://discord.com/users/878498815357894716", // Để "" sẽ tự lấy link ở discordCard.url
      facebook: "https://www.facebook.com/profile.php?id=100082639722723", // Dán link Facebook của bạn vào đây
      spotify: "https://open.spotify.com/user/31qfycl2htfcgdiqiep4vhbqp4fq?si=8b1c9b932f684f99", // Dán link Spotify của bạn vào đây
      email: "[EMAIL_ADDRESS]", // Dán địa chỉ email của bạn vào đây (vd: "ten@gmail.com")
    },
  },

  // 3. Thẻ hoạt động (ĐANG NGHE SPOTIFY - kiểu Discord RPC)
  studio: {
    avatar: "", // Ảnh/icon thẻ Spotify (để "" dùng icon Spotify mặc định)
    status: "ĐANG NGHE SPOTIFY",
    title: "SPOTIFY",
    subtitle: "Đang tải bài hát...",
    album: "Chill Playlist", // Tên album / playlist hiển thị trên RPC
    syncWithMusic: true, // true: tự động hiện tên bài hát, ca sĩ & tiến độ đang phát
    initialSeconds: 5 * 3600 + 20 * 60 + 49,
  },

  // 4. Nút DONATE & Hi Seri
  donate: {
    cardTitle: "DONATE",
    cardDesc: "",
    modalTitle: "DONATE",
    modalIntro: "",
    // Dán đường dẫn ảnh QR (.png, .jpg) hoặc link ảnh VietQR vào đây (để "" sẽ hiện QR mẫu)
    qrImage: "pic/avttik.png",
    bankName: "MoMo",
    accountNumber: "",
    accountName: "",
    transferNote: "",
  },

  hiSeri: {
    cardTitle: "Hey Seri",
    cardDesc: "Bộ sưu tập",
    modalTitle: "Hey Seri",
    modalIntro: "Bộ sưu tập",
    modalBoxHtml:
      "",
  },

  // 5. Thẻ Discord, Facebook, TikTok
  discordCard: {
    avatar: "pic/avt.png", // Avatar Discord (để "" dùng avatar mặc định)
    avatarFrame: "static.gif", // Đường dẫn ảnh/GIF viền Discord cho thẻ Discord (để "" dùng viền Discord mặc định)
    displayName: "nii.",
    username: "wzqty.06",
    url: "https://discord.com/users/1465381164075454561",
    statusText: "🟢",
    roleText: "",
    server: "",
    activity: "",
    note: "",
  },

  facebookCard: {
    avatar: "pic/fb.png", // Avatar Facebook (để "" dùng avatar mặc định)
    displayName: "Thao Linh",
    handle: "fb.com/lyn",
    url: "https://www.facebook.com/profile.php?id=100082639722723",
    followers: "1k",
    friends: "920",
    posts: "0",
    hometown: "",
    hobby: "",
    relationship: "Độc thân",
    bio: "",
    note: "",
  },

  tiktokCard: {
    avatar: "pic/avttik.png", // Avatar TikTok (để "" dùng avatar mặc định)
    displayName: "pni.",
    handle: "@wzqty.06",
    url: "https://www.tiktok.com/@wzqty.06",
    topic: "",
    hashtag: "",
    followers: "",
    schedule: "",
    note: "",
  },

  // 6. Danh sách nhạc (ĐANG PHÁT)
  // - defaultTrack: Số thứ tự bài mặc định khi vào trang (0 = bài đầu, 1 = bài thứ hai...) HOẶC tên bài hát (vd: "Shape of You")
  // - alwaysStartWithDefault: true = luôn mở bài mặc định khi vào/F5; false = nhớ bài đã nghe lần trước
  // - autoPlayOnVisit: true = tự động phát khi vào trang (nếu trình duyệt chặn, sẽ phát ngay khi chạm/click lần đầu)
  // - src: Đường dẫn file nhạc (.mp3, .wav, .ogg) hoặc URL (để "" nếu chạy mô phỏng)
  // - lyric: Đường dẫn file lyric .srt riêng cho từng bài (ví dụ: "lyric/shapeofyou.srt")
  defaultTrack: 3,
  alwaysStartWithDefault: true,
  autoPlayOnVisit: true,
  tracks: [
    { title: "Đó Chỉ Là Thành Phố Của Anh", artist: "Luxuyen", duration: "1:53", src: "music/1.mp3", lyric: "lyric/file.srt" },
    { title: "uocgianhaynoiyeutoi", artist: "Lil Liem", duration: "3:04", src: "music/Lil Liem - uocgianhaynoiyeutoi_128k.mp3", lyric: "lyric/shapeofyou.srt" },
    { title: "Text 07", artist: "W/n", duration: "4:18", src: "music/W_n - Text 07 (ft. 267)_128k.mp3", lyric: "lyric/cothamkhongve.srt" },
  ],

  // 7. Hiệu ứng thời tiết tự động chuyển đổi
  weather: {
    autoSwitch: true, // true: tự động chuyển, false: giữ cố định
    switchIntervalSec: 15, // Thời gian mỗi hiệu ứng (giây)
    modes: ["leaves"], // Thứ tự: mưa -> hoa rơi -> lá rơi "rain","sakura", "leaves
    initialMode: "rain",
    initialIntensityIdx: 0, // 0: Nhẹ, 1: Vừa, 2: Nặng
  },
};
