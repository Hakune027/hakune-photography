import { ChatCenteredDots, ImageSquare, SlidersHorizontal } from "@phosphor-icons/react";



export const primaryViews = [
  { id: "site", labelZh: "网站设置", labelJa: "サイト設定", icon: SlidersHorizontal },
  { id: "photos", labelZh: "照片资料库", labelJa: "写真ライブラリ", icon: ImageSquare },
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



const heroCoverPresetIds = new Set(heroCoverPresets.zh.map((preset) => preset.id));



export function normalizeHeroCoverPreset(value) {
  return heroCoverPresetIds.has(value) ? value : "editorial";
}



export const relatedLayoutPresets = {
  zh: [
    { id: "auto", label: "自动", hint: "按照片数量自动选择双联、三联或小网格。" },
    { id: "pair", label: "双联对页", hint: "两列并置，适合成对呼应的照片。" },
    { id: "trio", label: "三联画", hint: "三张等宽连续展开，节奏简洁。" },
    { id: "grid", label: "规整网格", hint: "统一尺寸的多图矩阵，浏览效率最高。" },
    { id: "stack", label: "错落堆叠", hint: "照片轻微旋转并重叠，形成实体印样感。" },
    { id: "polaroid", label: "拍立得卡片", hint: "白边相纸、轻微倾斜和克制阴影。" },
    { id: "filmstrip", label: "胶片条", hint: "浅色胶片框与齿孔节奏，保留连续观看感。" },
    { id: "contact", label: "联系印样", hint: "暖白工作台式网格，紧凑但不脱离页面气质。" },
    { id: "editorial", label: "杂志拼贴", hint: "大小错落与留白并置，强调画册编辑感。" },
    { id: "hero", label: "主图焦点", hint: "首张作为主视觉，其余照片形成辅助序列。" },
    { id: "stagger", label: "阶梯错位", hint: "照片上下错位排列，保持秩序同时增加流动感。" },
  ],
  ja: [
    { id: "auto", label: "自動", hint: "枚数に応じて2枚組・3枚組・小グリッドを選びます。" },
    { id: "pair", label: "見開き2枚", hint: "2列で並べ、対になる写真を見せます。" },
    { id: "trio", label: "3連作", hint: "3枚を同じ幅で連続させる簡潔な構成です。" },
    { id: "grid", label: "整列グリッド", hint: "均一なサイズの多写真マトリクスです。" },
    { id: "stack", label: "重ね置き", hint: "写真を少し回転・重ねてプリントの質感を作ります。" },
    { id: "polaroid", label: "ポラロイド", hint: "白い余白、控えめな傾きと影を使います。" },
    { id: "filmstrip", label: "フィルムストリップ", hint: "明るいフィルム枠とパーフォレーションで連続感を残します。" },
    { id: "contact", label: "コンタクトシート", hint: "温かい白の作業台に、写真と番号を整然と並べます。" },
    { id: "editorial", label: "エディトリアル", hint: "大小と余白を組み合わせ、写真集らしく編集します。" },
    { id: "hero", label: "メイン写真", hint: "1枚目を主役にし、残りを補助写真として配置します。" },
    { id: "stagger", label: "段違い", hint: "上下にずらし、秩序を保ちながら流れを作ります。" },
  ],
};



export const previewDevices = {
  desktop: { width: 1440, height: 1024, labelZh: "桌面", labelJa: "デスクトップ" },
  mobile: { width: 390, height: 844, labelZh: "手机", labelJa: "モバイル" },
};
