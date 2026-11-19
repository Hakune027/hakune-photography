import { ChatCenteredDots, ImageSquare, SlidersHorizontal, MusicNotes } from "@phosphor-icons/react";
import { normalizeHeroCoverPreset as normalizeSharedHeroCoverPreset } from "../hero-cover-presets.js";



export const primaryViews = [
  { id: "site", labelZh: "网站设置", labelJa: "サイト設定", icon: SlidersHorizontal },
  { id: "photos", labelZh: "照片资料库", labelJa: "写真ライブラリ", icon: ImageSquare },
  { id: "music", labelZh: "音乐盒", labelJa: "音楽箱", icon: MusicNotes },
  { id: "social", labelZh: "互动管理", labelJa: "リアクション管理", icon: ChatCenteredDots },
];



export const languageLabels = {
  zh: { name: "简体中文", nameJa: "簡体中国語", hint: "默认语言", hintJa: "既定言語" },
  ja: { name: "日本語", nameJa: "日本語", hint: "访客可切换", hintJa: "訪問者が切替可能" },
  en: { name: "ENGLISH", nameJa: "ENGLISH", hint: "辅助信息", hintJa: "補助情報" },
};



export const exhibitTypes = {
  zh: [
    ["auto", "自动编排 · 推荐"],
    ["editorial", "画册流 · 错落留白"],
    ["grid", "规整网格 · 适合多图"],
    ["sequence", "纵向叙事 · 大图交替"],
  ],
  ja: [
    ["auto", "自動レイアウト · 推奨"],
    ["editorial", "写真集フロー · 余白を活かす"],
    ["grid", "整列グリッド · 多数の写真向け"],
    ["sequence", "縦方向の物語 · 大判交互"],
  ],
};



export const exhibitTypeDescriptions = {
  zh: {
    auto: "按照片数量自动切换单幅、双幅、三幅或多图画册流。",
    editorial: "用大小与位置变化制造画册节奏，照片再多也会继续排版。",
    grid: "统一列宽、连续向下扩展，适合照片较多且需要清楚浏览的区块。",
    sequence: "每张照片保持较大尺寸并左右交替，适合强调观看顺序。",
  },
  ja: {
    auto: "写真数に応じて単写真・2枚・3枚・複数写真の流れを自動で切り替えます。",
    editorial: "大きさと位置の変化で写真集らしいリズムを作り、写真が増えても継続して配置します。",
    grid: "列幅を揃えて下方向へ連続配置します。写真が多く、明快に閲覧させたい章に向きます。",
    sequence: "各写真を大きく保ちながら左右交互に配置し、見る順序を強調します。",
  },
};



export const heroCoverPresets = {
  zh: [
    { id: "editorial", label: "编辑分栏", hint: "保留当前构图，标题在左、主图在右。" },
    { id: "reverse", label: "反向分栏", hint: "主图移到左侧，文字与信息位于右侧。" },
    { id: "centered", label: "居中画册", hint: "标题居中置顶，主图在下方完整展开。" },
    { id: "immersive", label: "全幅影像", hint: "以大幅照片为主，文字叠放在半透明纸面上。" },
    { id: "poster", label: "纵向海报", hint: "主图居中，标题与档案信息分列两侧。" },
  ],
  ja: [
    { id: "editorial", label: "編集分割", hint: "現在の構成を保ち、文字を左、写真を右に置きます。" },
    { id: "reverse", label: "反転分割", hint: "写真を左、文字と情報を右に配置します。" },
    { id: "centered", label: "中央写真集", hint: "見出しを中央上部に置き、写真を下に広く見せます。" },
    { id: "immersive", label: "全幅写真", hint: "大きな写真を主役にし、半透明の紙面へ文字を重ねます。" },
    { id: "poster", label: "縦型ポスター", hint: "写真を中央に置き、見出しと情報を左右に分けます。" },
  ],
};


export function normalizeHeroCoverPreset(value) {
  return normalizeSharedHeroCoverPreset(value);
}



export const relatedLayoutPresets = {
  zh: [
    { id: "auto", label: "自动", hint: "按照片数量自动选择双联、三联或小网格。" },
    { id: "aperture", label: "动态裁窗", hint: "3–6 张最佳 · 大幅裁窗、竖向切片与编号信息形成现代编辑节奏。" },
    { id: "horizon", label: "共同地平线", hint: "2–4 张最佳 · 按原比例分配宽度，照片底边齐平。" },
    { id: "scroll", label: "长卷漫游", hint: "3 张以上 · 大幅横向浏览，保留完整构图。" },
    { id: "echo", label: "远景与回声", hint: "3–6 张最佳 · 一张大景接两张细节，循环叙事。" },
    { id: "spread", label: "画册对页", hint: "偶数张最佳 · 宽窄对页交替，像翻阅摄影集。" },
    { id: "salon", label: "沙龙展墙", hint: "4 张以上 · 横图跨栏，竖图并列，保留观看顺序。" },
    { id: "rhythm", label: "交替呼吸", hint: "3 张以上 · 大幅照片逐张左右交替，留白形成节奏。" },
    { id: "screening", label: "单幅放映", hint: "精选组照 · 一次观看一张完整大图，纵向连续展开。" },
    { id: "pair", label: "双联对页", hint: "两列并置，适合成对呼应的照片。" },
    { id: "trio", label: "三联画", hint: "三张等宽连续展开，节奏简洁。" },
    { id: "grid", label: "规整网格", hint: "保留原比例的多图矩阵，空间不足时自动减少列数。" },
    { id: "stack", label: "错落堆叠", hint: "照片轻微旋转并重叠，形成实体印样感。" },
    { id: "polaroid", label: "拍立得卡片", hint: "白边相纸、轻微倾斜和克制阴影。" },
    { id: "filmstrip", label: "胶片条", hint: "浅色胶片框与齿孔节奏，保留连续观看感。" },
    { id: "contact", label: "联系印样", hint: "暖白工作台式网格，紧凑但不脱离页面气质。" },
    { id: "editorial", label: "杂志拼贴", hint: "两列影像与克制错落，保留足够的观看尺寸。" },
    { id: "hero", label: "主图焦点", hint: "首张作为主视觉，其余照片形成辅助序列。" },
    { id: "stagger", label: "阶梯错位", hint: "照片上下错位排列，保持秩序同时增加流动感。" },
  ],
  ja: [
    { id: "auto", label: "自動", hint: "枚数に応じて2枚組・3枚組・小グリッドを選びます。" },
    { id: "aperture", label: "動的フレーム", hint: "3〜6枚向け · 大判の窓、縦の切片、番号で現代的に編集します。" },
    { id: "horizon", label: "共通の地平線", hint: "2〜4枚向け · 元の比率を保ち、写真の下端を揃えます。" },
    { id: "scroll", label: "写真の巻物", hint: "3枚以上 · 大きな写真を横にスクロールして鑑賞。" },
    { id: "echo", label: "遠景と余韻", hint: "3〜6枚向け · 大きな遠景と2枚の細部を繰り返します。" },
    { id: "spread", label: "写真集の見開き", hint: "偶数枚向け · 幅の違うページを交互に配置します。" },
    { id: "salon", label: "サロン展示", hint: "4枚以上 · 横写真は大きく、縦写真は並べて順に展示。" },
    { id: "rhythm", label: "交互の余白", hint: "3枚以上 · 大きな写真を左右交互に配置します。" },
    { id: "screening", label: "一枚ずつの上映", hint: "厳選写真 · 全体を見せる大きな写真を縦に連ねます。" },
    { id: "pair", label: "見開き2枚", hint: "2列で並べ、対になる写真を見せます。" },
    { id: "trio", label: "3連作", hint: "3枚を同じ幅で連続させる簡潔な構成です。" },
    { id: "grid", label: "整列グリッド", hint: "元の比率を保ち、幅に応じて列数を減らします。" },
    { id: "stack", label: "重ね置き", hint: "写真を少し回転・重ねてプリントの質感を作ります。" },
    { id: "polaroid", label: "ポラロイド", hint: "白い余白、控えめな傾きと影を使います。" },
    { id: "filmstrip", label: "フィルムストリップ", hint: "明るいフィルム枠とパーフォレーションで連続感を残します。" },
    { id: "contact", label: "コンタクトシート", hint: "温かい白の作業台に、写真と番号を整然と並べます。" },
    { id: "editorial", label: "エディトリアル", hint: "2列と控えめな段差で、大きく見やすく展示します。" },
    { id: "hero", label: "メイン写真", hint: "1枚目を主役にし、残りを補助写真として配置します。" },
    { id: "stagger", label: "段違い", hint: "上下にずらし、秩序を保ちながら流れを作ります。" },
  ],
};



export const previewDevices = {
  desktop: { width: 1440, height: 1024, labelZh: "桌面", labelJa: "デスクトップ" },
  mobile: { width: 390, height: 844, labelZh: "手机", labelJa: "モバイル" },
};
