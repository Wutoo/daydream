/* DAYDREAM · 内容都在这里改，网页本身的逻辑不用动。
 * 小书每一页的内容在 js/book-content.js 里。 */

window.DAYDREAM_CONTENT = {

  // 点茶杯 / 茶壶时飘出来的一句话（随机取一条）
  teaLines: [
    "茶还温着，不急。",
    "今天的阳光很适合发呆。",
    "再坐一会儿吧。",
    "风把柳条吹起来了。",
    "时间在这里走得慢一些。"
  ],

  // 点猫时飘出来的一句话
  catLines: [
    "呼噜呼噜……",
    "它梦见了一条鱼。",
    "别吵，它在睡觉。",
    "翻了个身，继续睡。"
  ],

  // 相册：src 换成 assets/photos/ 里你自己的图片即可
  photos: [
    { src: "assets/photos/cat.webp", caption: "打盹的猫" },
    { src: "assets/photos/dog.webp", caption: "等你去散步" },
    { src: "assets/photos/tea.webp", caption: "还温着的茶" },
    { src: "assets/photos/hydrangea.webp", caption: "蓝绣球" },
    { src: "assets/photos/dove.webp", caption: "屋檐下的白鸽" },
    { src: "assets/photos/flowers.webp", caption: "窗边的花" }
  ]
};
