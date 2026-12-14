import { useMemo, useState } from "react";
import {
  INK_BLOOM_MAX_WATERMARKS,
  buildCollectionPoemLines,
  buildCollectionWatermarks,
  normalizeInkBloomConfig,
  resolveCollectionInkBloomConfig,
} from "../../../../shared/layouts/collection-entry-style.js";
import { InkBloomStage } from "../../../../public/modules/collections/index.js";
import { useStudioLanguage } from "../../core/index.js";

const ORIENTATION_OPTIONS = [
  { id: "vertical", zh: "竖排 · 右起", ja: "縦書き・右起" },
  { id: "horizontal", zh: "横排 · 左起", ja: "横書き・左起" },
];

const INK_THEME_OPTIONS = [
  { id: "auto", zh: "动态取色", ja: "自動採色" },
  { id: "light", zh: "月白 · 深底", ja: "月白・暗地" },
  { id: "dark", zh: "浓墨 · 浅底", ja: "濃墨・明地" },
];

const POSITION_OPTIONS = [
  { id: "top-right", zh: "右上", ja: "右上" },
  { id: "top-left", zh: "左上", ja: "左上" },
  { id: "bottom-right", zh: "右下", ja: "右下" },
  { id: "bottom-left", zh: "左下", ja: "左下" },
  { id: "center", zh: "居中", ja: "中央" },
];

const FONT_OPTIONS = [
  { id: "mincho", zh: "明朝体", ja: "明朝体" },
  { id: "serif", zh: "刊物宋体", ja: "明朝・宋" },
  { id: "cormorant", zh: "欧陆斜体", ja: "欧文斜体" },
  { id: "mono", zh: "等宽编号", ja: "等幅番号" },
];

const WM_STYLE_OPTIONS = [
  { id: "mincho", zh: "明朝大字", ja: "明朝大字" },
  { id: "outline", zh: "粗体描边", ja: "太字輪郭" },
  { id: "italic", zh: "衬线斜体", ja: "セリフ斜体" },
  { id: "mono", zh: "等宽编号", ja: "等幅番号" },
];

const WM_POS_OPTIONS = [
  { id: "top-left", zh: "左上", ja: "左上" },
  { id: "mid-left", zh: "左中", ja: "左中" },
  { id: "bottom-left", zh: "左下", ja: "左下" },
  { id: "bottom-left-sub", zh: "左下副行", ja: "左下副行" },
  { id: "top-right", zh: "右上", ja: "右上" },
  { id: "bottom-right", zh: "右下", ja: "右下" },
  { id: "center", zh: "居中", ja: "中央" },
];

export function CollectionInkBloomSettings({ value, collection, updatedDate = "", photoSrc, photoAlt, onChange }) {
  const { language: uiLanguage, ui } = useStudioLanguage();
  const [dragEnabled, setDragEnabled] = useState(true);
  const [pinned, setPinned] = useState(true);
  const config = useMemo(() => normalizeInkBloomConfig(value), [value]);
  const syncPoem = config.syncCollectionPoem !== false;
  const syncWatermarks = config.syncCollectionWatermarks !== false;
  const derivedPoem = useMemo(
    () => buildCollectionPoemLines(collection, { language: uiLanguage }),
    [collection, uiLanguage],
  );
  const derivedWatermarks = useMemo(
    () => buildCollectionWatermarks(collection, {
      language: uiLanguage,
      updatedDate,
      photoCount: collection?.photoIds?.length,
      watermarkOffsets: config.watermarkOffsets,
    }),
    [collection, uiLanguage, updatedDate, config.watermarkOffsets],
  );
  const previewConfig = useMemo(
    () => resolveCollectionInkBloomConfig({ ...collection, entryInkBloom: config }, {
      language: uiLanguage,
      updatedDate,
      photoCount: collection?.photoIds?.length,
    }),
    [collection, config, uiLanguage, updatedDate],
  );

  const updateConfig = (updater) => {
    const next = {
      poem: [...config.poem],
      poemStyle: { ...config.poemStyle },
      syncCollectionPoem: config.syncCollectionPoem,
      syncCollectionWatermarks: config.syncCollectionWatermarks,
      watermarkOffsets: {
        title: { ...config.watermarkOffsets.title },
        english: { ...config.watermarkOffsets.english },
        meta: { ...config.watermarkOffsets.meta },
      },
      watermarks: config.watermarks.map((item) => ({ ...item })),
    };
    updater(next);
    onChange(normalizeInkBloomConfig(next));
  };

  const updateStyle = (patch) => {
    updateConfig((next) => {
      Object.assign(next.poemStyle, patch);
    });
  };

  const updateWatermarkOffset = ({ index, slot, offsetX, offsetY }) => {
    updateConfig((next) => {
      if (syncWatermarks && slot && next.watermarkOffsets[slot]) {
        next.watermarkOffsets[slot] = { x: offsetX, y: offsetY };
      } else if (!syncWatermarks && next.watermarks[index]) {
        next.watermarks[index] = { ...next.watermarks[index], offsetX, offsetY };
      }
    });
  };

  const resetAllOffsets = () => {
    updateConfig((next) => {
      next.poemStyle.offsetX = 0;
      next.poemStyle.offsetY = 0;
      next.watermarkOffsets = {
        title: { x: 0, y: 0 },
        english: { x: 0, y: 0 },
        meta: { x: 0, y: 0 },
      };
      next.watermarks = next.watermarks.map((item) => ({ ...item, offsetX: 0, offsetY: 0 }));
    });
  };

  const setPoemSyncMode = (shouldSync) => {
    updateConfig((next) => {
      next.syncCollectionPoem = shouldSync;
      if (!shouldSync && derivedPoem.length) {
        next.poem = [...derivedPoem];
      }
    });
  };

  const setWatermarkSyncMode = (shouldSync) => {
    updateConfig((next) => {
      next.syncCollectionWatermarks = shouldSync;
      if (!shouldSync) {
        next.watermarks = derivedWatermarks.length
          ? derivedWatermarks.map((item) => ({ ...item }))
          : next.watermarks;
      }
    });
  };

  const addWatermark = () => {
    if (syncWatermarks) return;
    if (config.watermarks.length >= INK_BLOOM_MAX_WATERMARKS) return;
    updateConfig((next) => {
      next.watermarks.push({
        text: "ARCHIVE LAYER",
        style: "mono",
        pos: "top-right",
        visible: true,
      });
    });
  };

  const updateWatermark = (index, patch) => {
    updateConfig((next) => {
      if (!next.watermarks[index]) return;
      next.watermarks[index] = { ...next.watermarks[index], ...patch };
    });
  };

  const removeWatermark = (index) => {
    updateConfig((next) => {
      next.watermarks.splice(index, 1);
    });
  };

  return (
    <div className="studio-ink-bloom">
      <div className="studio-ink-bloom__stage-wrap">
        <InkBloomStage
          src={photoSrc}
          alt={photoAlt}
          config={previewConfig}
          className="studio-ink-bloom__stage"
          draggable={dragEnabled}
          pinned={pinned}
          onOffsetChange={({ offsetX, offsetY }) => updateStyle({ offsetX, offsetY })}
          onWatermarkOffsetChange={updateWatermarkOffset}
          ariaLabel={ui("浮世墨迹显影编辑预览", "浮世墨跡現像の編集プレビュー")}
        />
        <div className="studio-ink-bloom__telemetry">
          <code>POEM XY: {config.poemStyle.offsetX}, {config.poemStyle.offsetY}px</code>
          <div className="studio-ink-bloom__stage-actions">
            <button
              type="button"
              className="studio-ink-bloom__link-btn"
              onClick={resetAllOffsets}
            >
              {ui("全部坐标归零", "全座標リセット")}
            </button>
            <button
              type="button"
              className={`studio-ink-bloom__link-btn${dragEnabled ? " is-on" : ""}`}
              aria-pressed={dragEnabled}
              onClick={() => setDragEnabled((prev) => !prev)}
            >
              {dragEnabled ? ui("画幅拖拽移位：开", "ドラッグ移動：ON") : ui("画幅拖拽移位：关", "ドラッグ移動：OFF")}
            </button>
            <button
              type="button"
              className={`studio-ink-bloom__link-btn${pinned ? " is-on" : ""}`}
              aria-pressed={pinned}
              onClick={() => setPinned((prev) => !prev)}
            >
              {pinned ? ui("预览显影：定格", "現像プレビュー：固定") : ui("预览显影：随光标", "現像プレビュー：カーソル連動")}
            </button>
          </div>
        </div>
      </div>

      <div className="studio-ink-bloom__grid">
        <div className="studio-ink-bloom__col">
          <h4>{ui("01 / 主诗句文本", "01 / 主詩句テキスト")}</h4>
          <div className="studio-ink-bloom__segs">
            <button
              type="button"
              className={syncPoem ? "is-active" : ""}
              onClick={() => setPoemSyncMode(true)}
            >
              {ui("自动同步照片集介绍", "作品集紹介を自動同期")}
            </button>
            <button
              type="button"
              className={!syncPoem ? "is-active" : ""}
              onClick={() => setPoemSyncMode(false)}
            >
              {ui("自定义诗句", "カスタム詩句")}
            </button>
          </div>
          {syncPoem ? (
            <label className="studio-ink-bloom__field">
              <span>{ui("自动读取上方「分类文字 → 照片集介绍」（按换行分列 / 分行），并随访客语言实时切换。", "上の「作品集テキスト → 作品集紹介」を自動反映し、表示言語に合わせて切り替わります。")}</span>
              <textarea
                rows={6}
                value={derivedPoem.join("\n")}
                readOnly
                placeholder={ui("当前照片集介绍为空，请在上方填写或切换为自定义诗句。", "作品集紹介が空です。上で入力するかカスタム詩句へ切り替えてください。")}
              />
            </label>
          ) : (
            <label className="studio-ink-bloom__field">
              <span>{ui("诗句内容（每行一列 / 一行，留空可隐藏）", "詩句（1行ごとに列・行を分割、空欄で非表示）")}</span>
              <textarea
                rows={6}
                value={config.poem.join("\n")}
                spellCheck={false}
                placeholder={ui("输入诗句，每行一列...", "詩句を入力...")}
                onChange={(event) => {
                  const lines = event.target.value
                    .split("\n")
                    .map((line) => line.replace(/\r/g, ""))
                    .filter((line) => line.trim().length > 0);
                  updateConfig((next) => {
                    next.poem = lines;
                  });
                }}
              />
            </label>
          )}
        </div>

        <div className="studio-ink-bloom__col">
          <h4>{ui("02 / 版式与坐标", "02 / 組版と座標")}</h4>

          <div className="studio-ink-bloom__pair">
            <div className="studio-ink-bloom__group">
              <span>{ui("书写排向", "書字方向")}</span>
              <div className="studio-ink-bloom__segs">
                {ORIENTATION_OPTIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={config.poemStyle.orientation === item.id ? "is-active" : ""}
                    onClick={() => updateStyle({ orientation: item.id })}
                  >
                    {ui(item.zh, item.ja)}
                  </button>
                ))}
              </div>
            </div>

            <div className="studio-ink-bloom__group">
              <span>{ui("墨色明暗", "墨色の明暗")}</span>
              <div className="studio-ink-bloom__segs">
                {INK_THEME_OPTIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={config.poemStyle.inkTheme === item.id ? "is-active" : ""}
                    onClick={() => updateStyle({ inkTheme: item.id })}
                  >
                    {ui(item.zh, item.ja)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="studio-ink-bloom__group">
            <span>{ui("画幅基准锚点", "基準アンカー")}</span>
            <div className="studio-ink-bloom__segs">
              {POSITION_OPTIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={config.poemStyle.position === item.id ? "is-active" : ""}
                  onClick={() => updateStyle({ position: item.id, offsetX: 0, offsetY: 0 })}
                >
                  {ui(item.zh, item.ja)}
                </button>
              ))}
            </div>
          </div>

          <div className="studio-ink-bloom__offset-box">
            <div className="studio-ink-bloom__offset-head">
              <span>{ui("自由平移（上下 / 左右）", "自由オフセット（X / Y）")}</span>
              <button type="button" className="studio-ink-bloom__link-btn is-on" onClick={() => updateStyle({ offsetX: 0, offsetY: 0 })}>
                {ui("归零 0,0", "リセット 0,0")}
              </button>
            </div>
            <div className="studio-ink-bloom__pair">
              <label className="studio-ink-bloom__range">
                <span>
                  {ui("左右 (X)", "水平 (X)")}
                  <input
                    type="number"
                    min={-500}
                    max={500}
                    step={1}
                    value={config.poemStyle.offsetX}
                    onChange={(event) => updateStyle({ offsetX: Number(event.target.value) || 0 })}
                  />
                </span>
                <input
                  type="range"
                  min={-450}
                  max={450}
                  step={1}
                  value={Math.max(-450, Math.min(450, config.poemStyle.offsetX))}
                  onChange={(event) => updateStyle({ offsetX: Number(event.target.value) || 0 })}
                />
              </label>

              <label className="studio-ink-bloom__range">
                <span>
                  {ui("上下 (Y)", "垂直 (Y)")}
                  <input
                    type="number"
                    min={-400}
                    max={400}
                    step={1}
                    value={config.poemStyle.offsetY}
                    onChange={(event) => updateStyle({ offsetY: Number(event.target.value) || 0 })}
                  />
                </span>
                <input
                  type="range"
                  min={-320}
                  max={320}
                  step={1}
                  value={Math.max(-320, Math.min(320, config.poemStyle.offsetY))}
                  onChange={(event) => updateStyle({ offsetY: Number(event.target.value) || 0 })}
                />
              </label>
            </div>
          </div>

          <div className="studio-ink-bloom__group">
            <span>{ui("字体风格", "書体スタイル")}</span>
            <div className="studio-ink-bloom__segs">
              {FONT_OPTIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={config.poemStyle.font === item.id ? "is-active" : ""}
                  onClick={() => updateStyle({ font: item.id })}
                >
                  {ui(item.zh, item.ja)}
                </button>
              ))}
            </div>
          </div>

          <div className="studio-ink-bloom__trio">
            <label className="studio-ink-bloom__range">
              <span>{ui("字号", "文字サイズ")}<b>{config.poemStyle.size}px</b></span>
              <input
                type="range"
                min={14}
                max={36}
                step={1}
                value={config.poemStyle.size}
                onChange={(event) => updateStyle({ size: Number(event.target.value) })}
              />
            </label>
            <label className="studio-ink-bloom__range">
              <span>{ui("字距", "字間")}<b>{config.poemStyle.tracking.toFixed(2)}em</b></span>
              <input
                type="range"
                min={0.04}
                max={0.65}
                step={0.02}
                value={config.poemStyle.tracking}
                onChange={(event) => updateStyle({ tracking: Number(event.target.value) })}
              />
            </label>
            <label className="studio-ink-bloom__range">
              <span>{ui("列距", "行間")}<b>{config.poemStyle.gap}px</b></span>
              <input
                type="range"
                min={10}
                max={48}
                step={2}
                value={config.poemStyle.gap}
                onChange={(event) => updateStyle({ gap: Number(event.target.value) })}
              />
            </label>
          </div>
        </div>

        <div className="studio-ink-bloom__col">
          <div className="studio-ink-bloom__wm-head">
            <h4>{ui("03 / 叠层浮水印", "03 / 重ね透かし")}</h4>
            {!syncWatermarks && (
              <button
                type="button"
                className="studio-ink-bloom__link-btn is-on"
                disabled={config.watermarks.length >= INK_BLOOM_MAX_WATERMARKS}
                onClick={addWatermark}
              >
                {ui("+ 添加水印", "+ 透かしを追加")}
              </button>
            )}
          </div>
          <div className="studio-ink-bloom__segs">
            <button
              type="button"
              className={syncWatermarks ? "is-active" : ""}
              onClick={() => setWatermarkSyncMode(true)}
            >
              {ui("自动同步分类信息", "作品集情報を自動同期")}
            </button>
            <button
              type="button"
              className={!syncWatermarks ? "is-active" : ""}
              onClick={() => setWatermarkSyncMode(false)}
            >
              {ui("自定义浮水印", "カスタム透かし")}
            </button>
          </div>
          <p className="studio-ink-bloom__hint">
            {syncWatermarks
              ? ui("当前自动读取分类名称、简介、英文标题与更新信息，并随访客语言实时切换。", "作品集名・紹介・英語タイトル・更新情報を自動反映し、表示言語に合わせて切り替わります。")
              : ui(`可自由编辑混合模式浮水印，最多 ${INK_BLOOM_MAX_WATERMARKS} 层。`, `ブレンド透かしを自由に編集できます（最大 ${INK_BLOOM_MAX_WATERMARKS} 層）。`)}
          </p>

          {syncWatermarks ? (
            <div className="studio-ink-bloom__wm-list">
              {derivedWatermarks.map((wm, index) => (
                <div className="studio-ink-bloom__wm-card" key={wm.slot || `${wm.pos}-${index}`}>
                  <div className="studio-ink-bloom__wm-row">
                    <span className="studio-ink-bloom__wm-eye is-on" aria-hidden="true">◉</span>
                    <input type="text" value={wm.text} readOnly />
                    <input type="text" value={ui(WM_STYLE_OPTIONS.find((opt) => opt.id === wm.style)?.zh || "", WM_STYLE_OPTIONS.find((opt) => opt.id === wm.style)?.ja || "")} readOnly />
                    <input type="text" value={ui(WM_POS_OPTIONS.find((opt) => opt.id === wm.pos)?.zh || "", WM_POS_OPTIONS.find((opt) => opt.id === wm.pos)?.ja || "")} readOnly />
                    <button
                      type="button"
                      className="studio-ink-bloom__wm-del"
                      title={ui("重置此元素坐标", "座標をリセット")}
                      onClick={() => updateWatermarkOffset({ index, slot: wm.slot, offsetX: 0, offsetY: 0 })}
                    >
                      ↺
                    </button>
                  </div>
                  <div className="studio-ink-bloom__wm-coords">
                    <label>
                      <span>X</span>
                      <input
                        type="number"
                        min={-600}
                        max={600}
                        step={1}
                        value={wm.offsetX || 0}
                        onChange={(event) => updateWatermarkOffset({ index, slot: wm.slot, offsetX: Number(event.target.value) || 0, offsetY: wm.offsetY || 0 })}
                      />
                    </label>
                    <label>
                      <span>Y</span>
                      <input
                        type="number"
                        min={-450}
                        max={450}
                        step={1}
                        value={wm.offsetY || 0}
                        onChange={(event) => updateWatermarkOffset({ index, slot: wm.slot, offsetX: wm.offsetX || 0, offsetY: Number(event.target.value) || 0 })}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="studio-ink-bloom__wm-list">
              {config.watermarks.map((wm, index) => (
                <div className={`studio-ink-bloom__wm-card${wm.visible ? "" : " is-hidden"}`} key={index}>
                  <div className="studio-ink-bloom__wm-row">
                    <button
                      type="button"
                      className={`studio-ink-bloom__wm-eye${wm.visible ? " is-on" : ""}`}
                      title={wm.visible ? ui("隐藏此水印", "非表示にする") : ui("显示此水印", "表示する")}
                      onClick={() => updateWatermark(index, { visible: !wm.visible })}
                    >
                      {wm.visible ? "◉" : "○"}
                    </button>
                    <input
                      type="text"
                      value={wm.text}
                      placeholder={ui("输入水印文字...", "透かし文字を入力...")}
                      onChange={(event) => updateWatermark(index, { text: event.target.value })}
                    />
                    <select
                      value={wm.style}
                      onChange={(event) => updateWatermark(index, { style: event.target.value })}
                    >
                      {WM_STYLE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>{ui(opt.zh, opt.ja)}</option>
                      ))}
                    </select>
                    <select
                      value={wm.pos}
                      onChange={(event) => updateWatermark(index, { pos: event.target.value, offsetX: 0, offsetY: 0 })}
                    >
                      {WM_POS_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>{ui(opt.zh, opt.ja)}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="studio-ink-bloom__wm-del"
                      title={ui("删除此水印", "削除")}
                      onClick={() => removeWatermark(index)}
                    >
                      ✕
                    </button>
                  </div>
                  <div className="studio-ink-bloom__wm-coords">
                    <label>
                      <span>X</span>
                      <input
                        type="number"
                        min={-600}
                        max={600}
                        step={1}
                        value={wm.offsetX || 0}
                        onChange={(event) => updateWatermark(index, { offsetX: Number(event.target.value) || 0 })}
                      />
                    </label>
                    <label>
                      <span>Y</span>
                      <input
                        type="number"
                        min={-450}
                        max={450}
                        step={1}
                        value={wm.offsetY || 0}
                        onChange={(event) => updateWatermark(index, { offsetY: Number(event.target.value) || 0 })}
                      />
                    </label>
                    <button
                      type="button"
                      className="studio-ink-bloom__link-btn"
                      onClick={() => updateWatermark(index, { offsetX: 0, offsetY: 0 })}
                    >
                      {ui("归零", "0,0")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
