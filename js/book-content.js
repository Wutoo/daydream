/* DAYDREAM · 小书的每一页
 *
 * 顺序就是翻页顺序：封面 → 扉页 → 目录 → 关于我 → 贰（章节页）→ 01 → 02 → 03 → 叁 → 喜欢 → 肆 → 谢谢 → 未完待续
 * 每一页是一段 HTML，样式在 css/book.css 里（都写在 .pg 下面，按页面宽度等比缩放）。
 * 照片在 assets/book/ 里，由 tools/build_book_images.py 从 PPT 模板里裁出来。
 */

window.DAYDREAM_PAGES = [

// 0 封面
'<div class="pg cover">' +
  '<div class="cphoto"><img src="assets/book/cover.webp" alt="暮色里的江南水乡"></div>' +
  '<div class="cbody"><p class="kicker">About Me</p>' +
  '<h1 class="ctitle">吴涛</h1>' +
  '<p class="csub">AI · 拍摄 · 创新设计</p></div>' +
  '<span class="seal cseal">吴涛</span>' +
'</div>',

// 1 扉页
'<div class="pg titlepage">' +
  '<div class="frame"></div>' +
  '<div class="tcenter"><p class="kicker">A Little Book</p>' +
  '<h2 class="script big">吴涛</h2>' +
  '<p class="lead">关于我，和我的大学</p>' +
  '<span class="seal">吴涛</span></div>' +
  '<p class="tfoot">DAYDREAM · 互动庭院里的小书</p>' +
'</div>',

// 2 目录
'<div class="pg contents">' +
  '<div class="pad"><p class="kicker">Contents</p><h2 class="script">目录</h2></div>' +
  '<figure class="circle"><img src="assets/book/circle.webp" alt="清晨的水乡"></figure>' +
  '<ol class="toc">' +
    '<li><i>壹</i><b>关于我</b><small>信息安全 · AI、拍摄、创新设计</small></li>' +
    '<li><i>贰</i><b>大学里做过的有意义的事</b><small>跟拍实习 · 卫星志愿者 · 攻防比赛</small></li>' +
    '<li><i>叁</i><b>生活里的我</b><small>新奇的体验 · 爱吃的 · 爱玩的</small></li>' +
    '<li><i>肆</i><b>正在做，和接下来</b><small>攻防 · 四级 · 好好生活，认真赚钱</small></li>' +
  '</ol>' +
'</div>',

// 3 关于我
'<div class="pg about">' +
  '<div class="ph ph-top"><img src="assets/book/about.webp" alt="绿水和白墙"></div>' +
  '<div class="pad low"><p class="kicker">壹 · About Me</p>' +
  '<h2 class="name">吴涛</h2>' +
  '<dl class="facts">' +
    '<div><dt>专业</dt><dd>信息安全</dd></div>' +
    '<div><dt>能力标签</dt><dd><span class="tag">AI</span><span class="tag">拍摄</span><span class="tag">创新设计</span></dd></div>' +
    '<div><dt>邮箱</dt><dd class="mail">3371826616@qq.com</dd></div>' +
  '</dl>' +
  '<div class="tx"><p>比较在意自己的外在形象，也在意自己对未来的规划。</p></div></div>' +
'</div>',

// 4 贰 · 章节页
'<div class="pg section">' +
  '<img class="bleed" src="assets/book/section.webp" alt="临水的亭台">' +
  '<div class="veil"></div>' +
  '<div class="pad over"><p class="kicker light">Part Two</p>' +
  '<h2 class="script light big">贰<br>大学里做过的<br>有意义的事</h2>' +
  '<ol class="idx">' +
    '<li><i>01</i>婚礼跟拍实习</li>' +
    '<li><i>02</i>卫星活动志愿者</li>' +
    '<li><i>03</i>网络攻防比赛</li>' +
  '</ol></div>' +
'</div>',

// 5 01 · 婚礼跟拍实习
'<div class="pg story">' +
  '<div class="pad"><div class="head"><span class="num">01</span><p class="kicker">2026 年年初 · 寒假</p></div>' +
  '<h2 class="script sm">婚礼跟拍实习</h2>' +
  '<div class="ph"><img src="assets/book/wedding.webp" alt="落日下的小河"></div>' +
  '<div class="tx">' +
    '<p>26 年年初的寒假，我去做了一份拍照的实习：给新婚夫妇拍一些有意思的物料，也在接亲和婚礼现场做实时跟拍，前前后后拍了好几场。</p>' +
    '<p>在学校里，也跟拍过副区长访校、迎新晚会、影评人周这些大型活动。</p>' +
  '</div></div>' +
  '<p class="endtags"><span>物料拍摄</span><span>接亲跟拍</span><span>婚礼现场</span><span>大型活动</span></p>' +
'</div>',

// 6 02 · 卫星活动志愿者
'<div class="pg story">' +
  '<div class="pad"><div class="head"><span class="num">02</span><p class="kicker">2025 年 · 上半年</p></div>' +
  '<h2 class="script sm">卫星活动志愿者</h2>' +
  '<div class="ph"><img src="assets/book/volunteer.webp" alt="圆拱桥"></div>' +
  '<div class="tx">' +
    '<p>25 年上半年，我做了一学期的卫星活动志愿者，带小朋友们参观、学习卫星基地，也会给他们做一些卫星知识的科普。</p>' +
  '</div></div>' +
  '<p class="endtags"><span>带队参观</span><span>卫星基地</span><span>科普讲解</span></p>' +
'</div>',

// 7 03 · 网络攻防比赛
'<div class="pg contest">' +
  '<div class="ph ph-band"><img src="assets/book/contest.webp" alt="水边的老街"></div>' +
  '<div class="pad band"><div class="head"><span class="num">03</span><p class="kicker">在校期间</p></div>' +
  '<h2 class="script sm">网络攻防比赛</h2>' +
  '<div class="tx"><p>在校期间参加过大大小小的网络安全攻防比赛，比如古剑山网络攻防大赛、H&amp;CTF 这一类。</p></div>' +
  '<div class="award"><b>省三</b><span>数学统计建模大赛<br>省三等奖</span></div></div>' +
  '<p class="endtags"><span>古剑山</span><span>H&amp;CTF</span><span>数学统计建模</span></p>' +
'</div>',

// 8 叁 · 生活里的我
'<div class="pg life">' +
  '<div class="ph ph-band"><img src="assets/book/life.webp" alt="码头的摇橹船"></div>' +
  '<div class="pad band"><p class="kicker">Part Three</p>' +
  '<h2 class="script sm">叁 · 生活里的我</h2>' +
  '<p class="quote">“在生活中追求不一样的体验，<br>也有在快乐地生活。”</p>' +
  '<p class="chips">' +
    '<span class="c1">端过盘子</span>' +
    '<span class="c2">一个人跑到陌生的地方拍物料</span>' +
    '<span class="c2">和朋友半夜起床去海边看日出</span>' +
    '<span class="c3">夜爬泰山</span>' +
    '<span class="c2">和朋友打一整天麻将</span>' +
    '<span class="c0">……根本数不过来</span>' +
  '</p></div>' +
'</div>',

// 9 喜欢的 / 不喜欢的
'<div class="pg likes">' +
  '<div class="ph ph-col"><img src="assets/book/likes.webp" alt="黄昏里的小河"></div>' +
  '<div class="body"><p class="kicker">叁 · Likes</p>' +
  '<h2 class="script sm">喜欢的</h2>' +
  '<ul class="like">' +
    '<li><i>辣</i>辣条 · 火锅 · 川菜</li>' +
    '<li><i>甜</i>江浙菜 · 蛋糕 · 榴莲千层！</li>' +
    '<li><i>听</i>音乐</li>' +
    '<li><i>动</i>羽毛球 · 足球 · 乒乓球 · 台球</li>' +
    '<li><i>玩</i>游戏 · 旅游 · 拍照 · 喝点小酒</li>' +
  '</ul>' +
  '<h3 class="sub">不喜欢的</h3>' +
  '<div class="tx small"><p>一切让我有压力、烦恼的东西；社交；吃苦。</p>' +
  '<p>性格不太温和，日常比较有个性。比较执着，吃软不吃硬，喜欢沉浸在自己的小世界里。</p></div></div>' +
'</div>',

// 10 肆 · 正在做，和接下来
'<div class="pg now">' +
  '<div class="ph ph-band tall"><img src="assets/book/now.webp" alt="挂满灯笼的老街"></div>' +
  '<div class="pad band"><p class="kicker">Part Four</p>' +
  '<h2 class="script sm">肆 · 正在做，和接下来</h2>' +
  '<ul class="plan">' +
    '<li><i>正在学</i><b>攻防</b></li>' +
    '<li><i>正在备战</i><b>英语四级</b></li>' +
    '<li><i>想要做</i><b>好好生活，认真赚钱</b></li>' +
  '</ul>' +
  '<div class="tx"><p>也在意自己对未来的规划。</p></div></div>' +
'</div>',

// 11 谢谢
'<div class="pg thanks">' +
  '<img class="bleed" src="assets/book/thanks.webp" alt="暮色中的水乡">' +
  '<div class="veil soft"></div>' +
  '<div class="card"><p class="kicker">Thank You</p>' +
  '<h2 class="script">谢谢你来做客</h2>' +
  '<p class="mail">3371826616@qq.com</p>' +
  '<span class="seal">吴涛</span></div>' +
'</div>',

// 12 我的故事未完待续
'<div class="pg ending">' +
  '<img class="bleed" src="assets/book/tobe.webp" alt="白墙黑瓦的小镇和远山">' +
  '<div class="veil"></div>' +
  '<div class="endcard"><p class="kicker light">To Be Continued</p>' +
  '<h2 class="script light big">我的故事<br>未完待续</h2>' +
  '<span class="seal endseal">吴涛</span></div>' +
'</div>'
];
