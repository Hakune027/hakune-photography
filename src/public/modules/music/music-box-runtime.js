import {
  PUBLIC_MUSIC_LAST_TRACK_STORAGE_KEY,
  PUBLIC_MUSIC_LEGACY_TRACK_STORAGE_KEY,
  PUBLIC_MUSIC_NOISE_STORAGE_KEY,
  readStoredValue,
  removeStoredValue,
  writeStoredValue,
} from "../../../shared/preferences.js";
import { createPlaybackStartGuard } from "./playback-start-guard.js";
import { createDiscCoverController } from "./disc-cover-controller.js";
import { allowPrefetch, musicCovers } from "../shared/index.js";

export function initializeMusicBox(musicRoot) {
  const nativeDocument = musicRoot.ownerDocument;
  const window = nativeDocument.defaultView;
  const document = new Proxy(nativeDocument, {
    get(target, key) {
      if (key === "querySelector") return musicRoot.querySelector.bind(musicRoot);
      if (key === "querySelectorAll") return musicRoot.querySelectorAll.bind(musicRoot);
      if (key === "body") return musicRoot.querySelector("#pageRoot");
      if (key === "documentElement") return musicRoot.host;
      if (key === "addEventListener") return musicRoot.addEventListener.bind(musicRoot);
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  (function () {
        var $ = function (s) { return document.querySelector(s); };
  
        /* User-Uploaded Tracks Array (No Preset Music) */
        var tracks = [];
        var collections = [];
        var lastLibrarySnapshot = null;
        var expandedCollections = new Set();
        var collectionControllers = new Map();
        var uiLanguage = 'zh';
        function applyMusicLanguage(language) {
          uiLanguage = language === 'ja' ? 'ja' : 'zh';
          var ja = uiLanguage === 'ja';
          var labels = {
            '.drop-veil-title': ja ? '音声ファイルをドロップしてレコードに追加' : '释放以压制入黑胶档案',
            '#tonearmPivotGroup': ja ? 'トーンアームをクリックして再生・一時停止、ドラッグして位置を調整' : '点击唱臂播放或暂停，拖动调整进度',
            '.music-drawer': ja ? 'プレーヤー設定' : '唱片机播放设置',
            '.music-drawer-title': ja ? '再生設定' : '播放设置',
            '#drawerToggleLabel': ja ? '再生設定' : '播放设置',
            '#repeatToggle': ja ? '1曲リピート' : '单曲循环',
            '#repeatLabel': ja ? '1曲リピート' : '单曲循环',
            '#noiseToggle': ja ? 'レコードノイズ' : '胶片底噪',
            '#noiseLabel': ja ? 'レコードノイズ' : '胶片底噪',
            '#noiseLevel': ja ? 'ノイズの強さ' : '底噪强度',
            '#noiseLevelLabel': ja ? 'ノイズの強さ' : '底噪强度',
            '#noiseFaderControl': ja ? 'ノイズの強さ' : '底噪强度',
            '#drawerVolumeControl': ja ? '音量調節' : '音量调节',
            '#drawerToggle': ja ? '再生設定パネル' : '播放设置抽屉',
            '.tracklist-panel': ja ? '音楽箱の曲一覧' : '音乐盒曲目列表',
            '#pageTitle': ja ? '音楽箱' : '音乐盒',
            '.empty-title': ja ? '曲はまだありません' : '尚未收录曲目',
            '.empty-hint': ja ? 'Studio の「音楽箱」から音源を追加できます' : '在编辑器的「音乐盒」面板中添加音频',
            '#progressStatus': ja ? '読込中' : '加载中',
            '#progressControl': ja ? '再生位置' : '播放进度',
            '#rows': ja ? '曲目一覧' : '曲目目录',
          };
          Object.keys(labels).forEach(function (selector) {
            var element = $(selector);
            if (!element) return;
            if (selector === '#repeatToggle' || selector === '#noiseToggle' || selector === '#noiseLevel' || selector === '#noiseFaderControl' || selector === '#drawerVolumeControl' || selector === '#drawerToggle' || selector === '#tonearmPivotGroup' || selector === '.music-drawer' || selector === '.tracklist-panel' || selector === '#progressControl' || selector === '#rows') {
              element.setAttribute('aria-label', labels[selector]);
            } else {
              element.textContent = labels[selector];
            }
          });
          if (rowsEl && !rowsEl.hidden) {
            rowsEl.classList.add('is-view-static');
            renderTracklist();
            renderUI();
          }
        }
  
        /* Unified 600x600 Coordinate Space Geometry:
           Vinyl Spindle Center: (300, 300)
           Tonearm Pivot Center: (536, 52)
           Stylus Tip at θ = 0°:  (545.5, 444) -> dx0 = +9.5, dy0 = +392
           Playable Groove Radius Span: 261.6 down to 122.4 (span = 139.2) */
        var BAND_O = 261.6, TOTAL_SPAN = 139.2, BAND_I = BAND_O - TOTAL_SPAN;
        var PX = 536, PY = 52, CX = 300, CY = 300;
        var DX0 = 9.5, DY0 = 392;
        var REST = -11.5;
  
        function fmt(s) {
          if (!isFinite(s) || s < 0) return '--:--';
          s = Math.floor(s);
          return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
        }
  
        function escapeHtml(str) {
          return String(str || '').replace(/[&<>"']/g, function (m) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
          });
        }
  
        /* =========================================================================
           Pure-JS Embedded Audio Metadata & Album Cover Art Extractor
           Supports: ID3v2.2 / v2.3 / v2.4 (MP3/WAV/AIFF), FLAC, MP4/M4A, Ogg/Opus
           ========================================================================= */
        function deunsync(bytes) {
          var out = new Uint8Array(bytes.length), j = 0;
          for (var i = 0; i < bytes.length; i++) {
            out[j++] = bytes[i];
            if (bytes[i] === 0xFF && i + 1 < bytes.length && bytes[i + 1] === 0x00) {
              i++;
            }
          }
          return out.subarray(0, j);
        }
  
        function readSynchsafe(view, off) {
          return ((view.getUint8(off) & 0x7F) << 21) |
                 ((view.getUint8(off + 1) & 0x7F) << 14) |
                 ((view.getUint8(off + 2) & 0x7F) << 7) |
                 (view.getUint8(off + 3) & 0x7F);
        }
  
        function decodeText(bytes, encoding) {
          if (!bytes || !bytes.length) return '';
          try {
            if (encoding === 1) {
              if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
                return new TextDecoder('utf-16be').decode(bytes.subarray(2)).replace(/\0+$/, '').trim();
              }
              if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
                return new TextDecoder('utf-16le').decode(bytes.subarray(2)).replace(/\0+$/, '').trim();
              }
              return new TextDecoder('utf-16le').decode(bytes).replace(/\0+$/, '').trim();
            }
            if (encoding === 2) {
              return new TextDecoder('utf-16be').decode(bytes).replace(/\0+$/, '').trim();
            }
            if (encoding === 3) {
              return new TextDecoder('utf-8').decode(bytes).replace(/\0+$/, '').trim();
            }
            return new TextDecoder('iso-8859-1').decode(bytes).replace(/\0+$/, '').trim();
          } catch (e) {
            var s = '';
            for (var i = 0; i < bytes.length; i++) {
              if (bytes[i] >= 32) s += String.fromCharCode(bytes[i]);
            }
            return s.trim();
          }
        }
  
        function mimeFromMagic(bytes) {
          if (!bytes || bytes.length < 4) return 'image/jpeg';
          if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) return 'image/png';
          if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'image/gif';
          if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return 'image/webp';
          return 'image/jpeg';
        }
  
        function parseFlacPictureBlock(block) {
          if (!block || block.length < 32) return null;
          var v = new DataView(block.buffer, block.byteOffset, block.byteLength);
          var picType = v.getUint32(0);
          var mimeLen = v.getUint32(4);
          if (8 + mimeLen + 20 > block.length) return null;
          var mime = new TextDecoder('ascii').decode(block.subarray(8, 8 + mimeLen)) || 'image/jpeg';
          var descLen = v.getUint32(8 + mimeLen);
          var dataLenOffset = 8 + mimeLen + 4 + descLen + 16;
          if (dataLenOffset + 4 > block.length) return null;
          var dataLen = v.getUint32(dataLenOffset);
          var imgStart = dataLenOffset + 4;
          if (imgStart + dataLen > block.length) return null;
          var imgBytes = block.subarray(imgStart, imgStart + dataLen);
          if (!mime || mime === '-->') mime = mimeFromMagic(imgBytes);
          return { picType: picType, mime: mime, bytes: imgBytes };
        }
  
        function parseID3v2(bytes) {
          var res = { title: '', artist: '', cover: null };
          if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return res;
          var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          var ver = bytes[3];
          var flags = bytes[5];
          var tagSize = readSynchsafe(view, 6);
          var pos = 10;
          var end = Math.min(bytes.length, 10 + tagSize);
  
          if (ver >= 3 && (flags & 0x40) && pos + 4 <= end) {
            var extSize = ver === 4 ? readSynchsafe(view, pos) : view.getUint32(pos);
            pos += (ver === 4 ? extSize : extSize + 4);
          }
  
          var bestPicPriority = -1;
          while (pos < end) {
            if (bytes[pos] === 0) break;
            var frameId, frameSize, frameFlags = 0, headerLen;
            if (ver === 2) {
              if (pos + 6 > end) break;
              frameId = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2]);
              frameSize = (bytes[pos + 3] << 16) | (bytes[pos + 4] << 8) | bytes[pos + 5];
              headerLen = 6;
            } else {
              if (pos + 10 > end) break;
              frameId = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
              frameSize = ver === 4 ? readSynchsafe(view, pos + 4) : view.getUint32(pos + 4);
              frameFlags = view.getUint16(pos + 8);
              headerLen = 10;
            }
            if (frameSize <= 0 || pos + headerLen + frameSize > end) break;
            var rawFrame = bytes.subarray(pos + headerLen, pos + headerLen + frameSize);
            pos += headerLen + frameSize;
  
            var isUnsync = (ver === 4 && ((flags & 0x80) || (frameFlags & 0x0002)));
            var hasDataLen = (ver === 4 && (frameFlags & 0x0001));
            if (hasDataLen && rawFrame.length > 4) rawFrame = rawFrame.subarray(4);
            var frame = isUnsync ? deunsync(rawFrame) : rawFrame;
  
            if ((frameId === 'TIT2' || frameId === 'TT2') && frame.length > 1 && !res.title) {
              res.title = decodeText(frame.subarray(1), frame[0]);
            } else if ((frameId === 'TPE1' || frameId === 'TP1') && frame.length > 1 && !res.artist) {
              res.artist = decodeText(frame.subarray(1), frame[0]);
            } else if (frameId === 'APIC' && frame.length > 4) {
              var enc = frame[0];
              var p = 1;
              var mimeEnd = p;
              while (mimeEnd < frame.length && frame[mimeEnd] !== 0) mimeEnd++;
              var mime = new TextDecoder('ascii').decode(frame.subarray(p, mimeEnd)).toLowerCase();
              p = mimeEnd + 1;
              if (p >= frame.length) continue;
              var picType = frame[p++];
              if (enc === 1 || enc === 2) {
                while (p + 1 < frame.length && !(frame[p] === 0 && frame[p + 1] === 0)) p += 2;
                p += 2;
              } else {
                while (p < frame.length && frame[p] !== 0) p++;
                p += 1;
              }
              if (p < frame.length) {
                var imgBytes = frame.subarray(p);
                if (!mime || mime === 'jpg') mime = mimeFromMagic(imgBytes);
                var priority = picType === 3 ? 10 : (picType === 0 ? 5 : 1);
                if (priority > bestPicPriority) {
                  bestPicPriority = priority;
                  res.cover = new Blob([imgBytes], { type: mime });
                }
              }
            } else if (frameId === 'PIC' && frame.length > 6) {
              var enc2 = frame[0];
              var fmtStr = String.fromCharCode(frame[1], frame[2], frame[3]).toUpperCase();
              var picType2 = frame[4];
              var p2 = 5;
              if (enc2 === 1 || enc2 === 2) {
                while (p2 + 1 < frame.length && !(frame[p2] === 0 && frame[p2 + 1] === 0)) p2 += 2;
                p2 += 2;
              } else {
                while (p2 < frame.length && frame[p2] !== 0) p2++;
                p2 += 1;
              }
              if (p2 < frame.length) {
                var imgBytes2 = frame.subarray(p2);
                var mime2 = fmtStr === 'PNG' ? 'image/png' : mimeFromMagic(imgBytes2);
                var priority2 = picType2 === 3 ? 10 : 1;
                if (priority2 > bestPicPriority) {
                  bestPicPriority = priority2;
                  res.cover = new Blob([imgBytes2], { type: mime2 });
                }
              }
            }
          }
          return res;
        }
  
        function parseVorbisComments(bytes, res) {
          if (bytes.length < 8) return;
          var v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          var vendorLen = v.getUint32(0, true);
          var p = 4 + vendorLen;
          if (p + 4 > bytes.length) return;
          var count = v.getUint32(p, true);
          p += 4;
          var bestPri = -1;
          for (var i = 0; i < count && p + 4 <= bytes.length; i++) {
            var len = v.getUint32(p, true);
            p += 4;
            if (len <= 0 || p + len > bytes.length) break;
            var entry = new TextDecoder('utf-8').decode(bytes.subarray(p, p + len));
            p += len;
            var eq = entry.indexOf('=');
            if (eq === -1) continue;
            var key = entry.slice(0, eq).toUpperCase();
            var val = entry.slice(eq + 1);
            if (key === 'TITLE' && !res.title) res.title = val.trim();
            else if (key === 'ARTIST' && !res.artist) res.artist = val.trim();
            else if (key === 'METADATA_BLOCK_PICTURE') {
              try {
                var bin = atob(val.trim());
                var arr = new Uint8Array(bin.length);
                for (var k = 0; k < bin.length; k++) arr[k] = bin.charCodeAt(k);
                var pic = parseFlacPictureBlock(arr);
                if (pic) {
                  var pri = pic.picType === 3 ? 10 : 1;
                  if (pri > bestPri) {
                    bestPri = pri;
                    res.cover = new Blob([pic.bytes], { type: pic.mime });
                  }
                }
              } catch (e) {}
            }
          }
        }
  
        function parseFLAC(bytes) {
          var res = { title: '', artist: '', cover: null };
          if (bytes.length < 8 || bytes[0] !== 0x66 || bytes[1] !== 0x4C || bytes[2] !== 0x61 || bytes[3] !== 0x43) return res;
          var pos = 4, bestPri = -1;
          while (pos + 4 <= bytes.length) {
            var h = bytes[pos];
            var isLast = (h & 0x80) !== 0;
            var type = h & 0x7F;
            var len = (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
            pos += 4;
            if (pos + len > bytes.length) break;
            var block = bytes.subarray(pos, pos + len);
            pos += len;
            if (type === 4) {
              parseVorbisComments(block, res);
            } else if (type === 6) {
              var pic = parseFlacPictureBlock(block);
              if (pic) {
                var pri = pic.picType === 3 ? 10 : 1;
                if (pri > bestPri) {
                  bestPri = pri;
                  res.cover = new Blob([pic.bytes], { type: pic.mime });
                }
              }
            }
            if (isLast) break;
          }
          return res;
        }
  
        function parseMP4(bytes) {
          var res = { title: '', artist: '', cover: null };
          if (bytes.length < 12 || bytes[4] !== 0x66 || bytes[5] !== 0x74 || bytes[6] !== 0x79 || bytes[7] !== 0x70) return res;
          var v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  
          function fourCC(off) {
            return String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
          }
  
          function walk(start, end) {
            var p = start;
            while (p + 8 <= end) {
              var size = v.getUint32(p);
              var type = fourCC(p + 4);
              var hdr = 8;
              if (size === 1 && p + 16 <= end) {
                size = Number(v.getBigUint64(p + 8));
                hdr = 16;
              } else if (size === 0) {
                size = end - p;
              }
              if (size < hdr || p + size > end) break;
              var bodyStart = p + hdr;
              var bodyEnd = p + size;
  
              if (type === 'moov' || type === 'udta' || type === 'ilst') {
                walk(bodyStart, bodyEnd);
              } else if (type === 'meta' && bodyStart + 4 <= bodyEnd) {
                walk(bodyStart + 4, bodyEnd);
              } else if (type === 'covr' || type === '©nam' || type === '©ART') {
                var q = bodyStart;
                while (q + 16 <= bodyEnd) {
                  var dSize = v.getUint32(q);
                  var dType = fourCC(q + 4);
                  if (dSize < 16 || q + dSize > bodyEnd) break;
                  if (dType === 'data') {
                    var indicator = v.getUint32(q + 8);
                    var payload = bytes.subarray(q + 16, q + dSize);
                    if (type === 'covr' && !res.cover) {
                      var mime = indicator === 14 ? 'image/png' : (indicator === 13 ? 'image/jpeg' : mimeFromMagic(payload));
                      res.cover = new Blob([payload], { type: mime });
                    } else if (type === '©nam' && !res.title) {
                      res.title = new TextDecoder('utf-8').decode(payload).trim();
                    } else if (type === '©ART' && !res.artist) {
                      res.artist = new TextDecoder('utf-8').decode(payload).trim();
                    }
                  }
                  q += dSize;
                }
              }
              p += size;
            }
          }
          walk(0, bytes.length);
          return res;
        }
  
        function parseOgg(bytes) {
          var res = { title: '', artist: '', cover: null };
          if (bytes.length < 32 || bytes[0] !== 0x4F || bytes[1] !== 0x67 || bytes[2] !== 0x67 || bytes[3] !== 0x53) return res;
          for (var i = 0; i < bytes.length - 16; i++) {
            if (bytes[i] === 0x03 && bytes[i + 1] === 0x76 && bytes[i + 2] === 0x6F &&
                bytes[i + 3] === 0x72 && bytes[i + 4] === 0x62 && bytes[i + 5] === 0x69 && bytes[i + 6] === 0x73) {
              parseVorbisComments(bytes.subarray(i + 7), res);
              break;
            }
            if (bytes[i] === 0x4F && bytes[i + 1] === 0x70 && bytes[i + 2] === 0x75 && bytes[i + 3] === 0x73 &&
                bytes[i + 4] === 0x54 && bytes[i + 5] === 0x61 && bytes[i + 6] === 0x67 && bytes[i + 7] === 0x73) {
              parseVorbisComments(bytes.subarray(i + 8), res);
              break;
            }
          }
          return res;
        }
  
        function extractAudioMetadata(file) {
          var sliceSize = Math.min(file.size, 6 * 1024 * 1024);
          return file.slice(0, sliceSize).arrayBuffer().then(function (buf) {
            var bytes = new Uint8Array(buf);
            if (bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
              return parseID3v2(bytes);
            }
            if (bytes.length >= 4 && bytes[0] === 0x66 && bytes[1] === 0x4C && bytes[2] === 0x61 && bytes[3] === 0x43) {
              return parseFLAC(bytes);
            }
            if (bytes.length >= 8 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
              return parseMP4(bytes);
            }
            if (bytes.length >= 4 && bytes[0] === 0x4F && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
              return parseOgg(bytes);
            }
            return { title: '', artist: '', cover: null };
          }).catch(function () {
            return { title: '', artist: '', cover: null };
          });
        }
  
        /* =========================================================================
           Dynamic Vinyl Grooves & Center Label Cover Art Renderer
           ========================================================================= */
        var groovesEl = $('#grooves');
        var labelCoverGroup = $('#labelCoverGroup');
        var labelCoverImg = $('#labelCoverImg');
        var labelDefaultTypo = $('#labelDefaultTypo');
        var discCover = createDiscCoverController({
          labelCoverGroup: labelCoverGroup,
          labelCoverImg: labelCoverImg,
          labelDefaultTypo: labelDefaultTypo,
        });
  
        function buildGrooves() {
          groovesEl.innerHTML = '';
          var ns = 'http://www.w3.org/2000/svg', seed = 7, frag = document.createDocumentFragment();
          function rnd() {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647;
          }
          function add(r, col, op, w) {
            var c = document.createElementNS(ns, 'circle');
            c.setAttribute('cx', 300);
            c.setAttribute('cy', 300);
            c.setAttribute('r', r.toFixed(2));
            c.setAttribute('stroke', col);
            c.setAttribute('stroke-opacity', op.toFixed(3));
            c.setAttribute('stroke-width', w);
            frag.appendChild(c);
          }
          var r;
          for (r = 265.2; r <= 281.2; r += 1.6) {
            add(r, '#FFFFFF', 0.025 + rnd() * 0.035, 0.65);
            add(r - 0.55, '#000000', 0.35, 0.55);
          }
          for (r = BAND_I; r <= BAND_O; r += 1.15) {
            var mod = 0.03 + rnd() * 0.095;
            add(r, '#FFFFFF', mod, 0.58);
            add(r - 0.48, '#000000', 0.42, 0.52);
          }
          for (r = 103.5; r <= 116.5; r += 3.2) {
            add(r, '#FFFFFF', 0.035 + rnd() * 0.025, 0.65);
          }
          add(102.2, '#FFFFFF', 0.09, 0.85);
          groovesEl.appendChild(frag);
        }
  
        function updateDiscCover() {
          var cur = tracks[idx];
          discCover.update(cur ? (cur.labelUrl || cur.coverUrl || '') : '');
        }
  
        buildGrooves();
  
        /* =========================================================================
           Exact Tonearm Radial Positioning Math (Binary Search Solver)
           ========================================================================= */
        function dist(th) {
          var a = th * Math.PI / 180;
          var cosA = Math.cos(a), sinA = Math.sin(a);
          var tipX = PX + DX0 * cosA - DY0 * sinA;
          var tipY = PY + DX0 * sinA + DY0 * cosA;
          return Math.hypot(tipX - CX, tipY - CY);
        }
  
        function thetaFor(d) {
          var lo = -6, hi = 40;
          for (var i = 0; i < 30; i++) {
            var m = (lo + hi) / 2;
            if (dist(m) > d) lo = m;
            else hi = m;
          }
          return (lo + hi) / 2;
        }
  
        function needleD(p) {
          var progress = Math.min(1, Math.max(0, isFinite(p) ? p : 0));
          return BAND_O - progress * TOTAL_SPAN;
        }

        function progressFromTheta(th) {
          return Math.min(1, Math.max(0, (BAND_O - dist(th)) / TOTAL_SPAN));
        }

        var THETA_OUTER = thetaFor(BAND_O);
        var THETA_INNER = thetaFor(BAND_I);
        var ARM_PLAY_DROP_THRESHOLD = THETA_OUTER - 2.5;
  
        /* =========================================================================
           HTMLAudioElement + Web Audio API (Vinyl Crackle)
           ========================================================================= */
        var audioEl = new Audio();
        audioEl.preload = allowPrefetch() ? 'auto' : 'metadata';
        // Warm only the next track's metadata once the current track is buffered.
        var nextAudio = null;
        function releaseNextAudio() {
          if (!nextAudio) return;
          nextAudio.removeAttribute('src');
          nextAudio.load();
          nextAudio = null;
        }
        function warmNextAudio() {
          if (nextAudio || disposed || repeatOne || swapping || !playing || audioEl.paused ||
              tracks.length < 2 || !Number.isFinite(audioEl.duration) ||
              audioEl.duration - audioEl.currentTime > 12 || !allowPrefetch()) return;
          var buffered = audioEl.buffered;
          if (!buffered.length || buffered.end(buffered.length - 1) < audioEl.duration - 0.25) return;
          var nextUrl = tracks[(idx + 1) % tracks.length].audioUrl;
          if (!nextUrl || nextUrl.startsWith('blob:')) return;
          nextAudio = new Audio();
          nextAudio.preload = 'metadata';
          nextAudio.src = resolveTrackSourceUrl(nextUrl);
        }
        var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var mutedUntilNeedleLands = false;
        var playRequest = 0;
        var startGuard = createPlaybackStartGuard(audioEl, {
          canRecover: function () {
            return !disposed && playing && settled && !swapping && !isSeekingProgress && !mutedUntilNeedleLands;
          },
          restart: function () {
            // Keep the same source, buffer and position, like a manual pause/play.
            audioEl.pause();
            resumeAudioContext();
            requestAudioPlay(false);
          },
          onFailure: function () { setPlaying(false); },
        });

        function resumeAudioContext() {
          if (ac && (ac.state === 'suspended' || ac.state === 'interrupted')) {
            ac.resume().catch(function () {});
          }
        }

        function resolveTrackSourceUrl(url) {
          if (!url) return '';
          try {
            return new URL(url, nativeDocument.baseURI).href;
          } catch (e) {
            return String(url);
          }
        }

        function requestAudioPlay(muted) {
          var req = ++playRequest;
          if (muted) {
            audioEl.muted = true;
            mutedUntilNeedleLands = true;
          }
          function onPlayFailed() {
            if (req !== playRequest || disposed) return;
            if (mutedUntilNeedleLands) {
              audioEl.muted = false;
              mutedUntilNeedleLands = false;
            } else if (playing && settled) {
              setPlaying(false);
            }
          }
          // A previous play() can settle after a new track has already started.
          // Explicit pauses are synchronous. A stale promise must never pause it.
          try {
            Promise.resolve(audioEl.play()).catch(onPlayFailed);
          } catch (e) {
            onPlayFailed();
          }
        }
  
        var ac = null, master, cGain, mediaSrc = null;
        var musicAnalyser = null, analyserData = null, innerBreath = 0, outerBreath = 0;
        var lastBroadcastPlaying = null, lastBroadcastTitle = null, lastBroadcastIndex = -1, lastBreathPost = 0;
        var guideArcsEl = document.querySelector('.guide-arcs');
        var fxEnabled = readStoredValue(PUBLIC_MUSIC_NOISE_STORAGE_KEY, 'on') !== 'off';
        var noiseLevel = Number($('#noiseLevel').value) / 100;
        var repeatOne = false;
        var volumeLevel = 0.60;
        audioEl.volume = volumeLevel;
  
        function initAudio() {
          if (ac) return true;
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return false;
          try {
            ac = new AC();
            master = ac.createGain();
            master.gain.value = volumeLevel;
            audioEl.volume = 1;
            master.connect(ac.destination);
  
            musicAnalyser = ac.createAnalyser();
            musicAnalyser.fftSize = 256;
            musicAnalyser.smoothingTimeConstant = 0.72;
            analyserData = new Uint8Array(musicAnalyser.fftSize);
  
            mediaSrc = ac.createMediaElementSource(audioEl);
            mediaSrc.connect(musicAnalyser);
            musicAnalyser.connect(master);
  
            var hp = ac.createBiquadFilter();
            hp.type = 'highpass';
            hp.frequency.value = 130;
            var lp = ac.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = 3300;
            lp.Q.value = 0.42;
  
            var len = Math.floor(ac.sampleRate * 2.5), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0), i, j;
            for (i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.014;
            for (i = 0; i < 18; i++) {
              var pos = Math.floor(Math.random() * (len - 200)), amp = 0.25 + Math.random() * 0.42;
              for (j = 0; j < 64; j++) d[pos + j] += (Math.random() * 2 - 1) * amp * Math.exp(-j / 9.5);
            }
            var src = ac.createBufferSource();
            src.buffer = buf;
            src.loop = true;
            cGain = ac.createGain();
            cGain.gain.value = 0;
            src.connect(cGain);
            cGain.connect(hp);
            hp.connect(lp);
            lp.connect(ac.destination);
            src.start();
            return true;
          } catch (e) {
            ac = null;
            return false;
          }
        }
  
        /* Soft Tactile Vinyl Slip Sound When Placing Record on Spindle */
        function slipSound() {
          if (!fxEnabled || !ac) return;
          var t = ac.currentTime;
          var len = Math.floor(ac.sampleRate * 0.14);
          var buf = ac.createBuffer(1, len, ac.sampleRate);
          var data = buf.getChannelData(0);
          for (var i = 0; i < len; i++) {
            var env = Math.sin((i / len) * Math.PI);
            data[i] = (Math.random() * 2 - 1) * env * 0.08;
          }
          var src = ac.createBufferSource();
          src.buffer = buf;
          var bp = ac.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(520, t);
          bp.frequency.exponentialRampToValueAtTime(240, t + 0.14);
          bp.Q.value = 1.4;
          var g = ac.createGain();
          g.gain.setValueAtTime(0.45, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
          src.connect(bp);
          bp.connect(g);
          g.connect(ac.destination);
          src.start(t);
        }
  
        function landed() {
          settled = true;
          if (ac && cGain) {
            cGain.gain.setTargetAtTime(fxEnabled ? noiseLevel : 0, ac.currentTime, 0.08);
          }
          if (tracks[idx] && playing) {
            if (Math.abs((audioEl.currentTime || 0) - elapsed) > 0.25) {
              try { audioEl.currentTime = elapsed; } catch (e) {}
            }
            if (mutedUntilNeedleLands) {
              audioEl.muted = false;
              mutedUntilNeedleLands = false;
            }
            if (audioEl.paused) requestAudioPlay(false);
            if (nativeDocument.hidden) startGuard.start();
          }
        }
  
        function lifted() {
          startGuard.stop();
          settled = false;
          playRequest += 1;
          if (ac && cGain) {
            cGain.gain.setTargetAtTime(0, ac.currentTime, 0.05);
          }
          if (!audioEl.paused) {
            if (Number.isFinite(audioEl.currentTime)) elapsed = audioEl.currentTime;
            audioEl.pause();
          }
        }
  
        audioEl.addEventListener('progress', function () {
          updateBufferedBar();
        });

        audioEl.addEventListener('timeupdate', function () {
          warmNextAudio();
          if (settled && !isSeekingProgress && !audioEl.paused) elapsed = audioEl.currentTime;
          if (buffering && audioEl.readyState >= 3 && !audioEl.paused) setBuffering(false);
          updateBufferedBar();
        });

        audioEl.addEventListener('waiting', function () {
          if (playing && tracks.length > 0 && !swapping) setBuffering(true);
        });

        audioEl.addEventListener('stalled', function () {
          if (playing && tracks.length > 0 && !swapping && audioEl.readyState < 3) setBuffering(true);
        });

        audioEl.addEventListener('seeking', function () {
          if (playing && tracks.length > 0 && !swapping && audioEl.readyState < 3) setBuffering(true);
        });

        audioEl.addEventListener('canplay', function () {
          updateBufferedBar();
          if (buffering) setBuffering(false);
        });

        audioEl.addEventListener('playing', function () {
          updateBufferedBar();
          setBuffering(false);
        });

        audioEl.addEventListener('error', function () {
          startGuard.stop();
          setBuffering(false);
        });

        audioEl.addEventListener('loadedmetadata', function () {
          if (tracks[idx] && isFinite(audioEl.duration) && audioEl.duration > 0) {
            tracks[idx].dur = audioEl.duration;
            syncTrackDurationUI(idx);
          }
          updateBufferedBar();
          renderProgress(elapsed, getTrackDuration(), true);
        });

        audioEl.addEventListener('durationchange', function () {
          if (tracks[idx] && isFinite(audioEl.duration) && audioEl.duration > 0) {
            tracks[idx].dur = audioEl.duration;
            syncTrackDurationUI(idx);
          }
          updateBufferedBar();
          renderProgress(elapsed, getTrackDuration(), true);
        });

        audioEl.addEventListener('ended', function () {
          startGuard.stop();
          setBuffering(false);
          if (playing && !disposed) onEnd();
        });
  
        /* =========================================================================
           Tactile Record-Swap Choreography (Lift Arm -> Slide Out -> Slide In -> Cue)
           ========================================================================= */
        var idx = 0, selectedIdx = 0, elapsed = 0, playing = false, settled = false, swapping = false;
        var omega = 0, recAngle = 0, armTheta = REST, lift = 0.22;
        var deck = $('#deck'), discCarrier = $('#discCarrier'), rec = $('#rec'), shimmer = $('#vinylShimmer'), plinthRpmVal = $('#plinthRpmVal'), lastRpmStr = '';
        var arm = $('#tonearmPivotGroup'), armSh = $('#tonearmShadowGroup');
        var rowsEl = $('#rows'), emptyDropzone = $('#emptyDropzone');
        var musicProgress = $('#musicProgress'), progressControl = $('#progressControl'), progressCanvas = $('#progressCanvas'), progressBuffered = $('#progressBuffered'), progressFill = $('#progressFill'), progressThumb = $('#progressThumb'), progressHover = $('#progressHover'), progressCurrent = $('#progressCurrent'), progressDuration = $('#progressDuration'), progressStatus = $('#progressStatus');
        if (progressControl && !progressCanvas) {
          progressCanvas = nativeDocument.createElement('canvas');
          progressCanvas.id = 'progressCanvas';
          progressCanvas.className = 'music-progress-canvas';
          progressCanvas.setAttribute('aria-hidden', 'true');
          progressCanvas.style.cssText = 'position:absolute;left:0;right:0;bottom:50%;width:100%;height:46px;margin-bottom:-4px;display:block;pointer-events:none;';
          progressControl.insertBefore(progressCanvas, progressControl.firstChild);
        }
        var isSeekingProgress = false, seekPreviewRatio = 0, lastProgressPct = '', lastProgressCurStr = '', lastProgressDurStr = '', lastBufferedPct = '';
        var progressRatio = 0, isHoveringProgress = false;
        var particleSpawnAccum = 0, particleLastX = -1, progressParticles = [];
        var progressThemeDirty = true, progressVisualDirty = false, progressColors = null;

        function readProgressColors() {
          if (!progressThemeDirty && progressColors) return progressColors;
          var styleSource = musicProgress ? window.getComputedStyle(musicProgress) : null;
          var isDark = document.documentElement.dataset.themeMode === 'dark';
          progressColors = {
            accent: (styleSource && styleSource.getPropertyValue('--index-accent').trim()) || (isDark ? '#C96559' : '#B83B32'),
            muted: (styleSource && styleSource.getPropertyValue('--index-muted').trim()) || (isDark ? '#948D82' : '#6E6A63')
          };
          progressThemeDirty = false;
          return progressColors;
        }

        function spawnProgressParticle(originX, baseY, burst, compact) {
          if (reduceMotion || originX <= 2) return;
          if (progressParticles.length >= (compact ? 7 : 10)) progressParticles.shift();
          var roll = Math.random();
          var noteType = roll < 0.48 ? 0 : (roll < 0.76 ? 1 : 2);
          var speedScale = compact ? 0.74 : 1;
          progressParticles.push({
            x: originX - Math.random() * (burst ? 3 : 1.5),
            y: baseY - 1 - Math.random() * (burst ? 2 : 1),
            vx: -(14 + Math.random() * (burst ? 12 : 9.5) + innerBreath * 6) * speedScale,
            vy: -(12.5 + Math.random() * (burst ? 6 : 5) + innerBreath * 4) * (compact ? 0.68 : 1),
            swayAmp: (compact ? 1.2 : 1.8) + Math.random() * (compact ? 1.2 : 1.8),
            swayFreq: 2.2 + Math.random() * 1.4,
            phase: Math.random() * Math.PI * 2,
            rot: -(0.06 + Math.random() * 0.16),
            life: 0,
            maxLife: (compact ? (burst ? 1.25 : 1.55) : (burst ? 1.55 : 1.9)) + Math.random() * (compact ? 0.45 : 0.65),
            scale: (compact ? 0.7 : 0.78) + Math.random() * (compact ? 0.2 : 0.26),
            peakAlpha: 0.44 + Math.random() * 0.2,
            type: noteType,
            inkTone: Math.random() > 0.76
          });
        }

        function stepProgressParticles(dt, emitting, canvasW, canvasH) {
          if (reduceMotion) {
            progressParticles.length = 0;
            return;
          }
          var compact = canvasH <= 36 || canvasW <= 380;
          var baseY = canvasH - 4;
          var playX = Math.max(0, Math.min(canvasW, progressRatio * canvasW));
          if (emitting && playX > 3) {
            var spawnRate = (compact ? 0.52 : 0.65) + innerBreath * (compact ? 0.75 : 0.95);
            particleSpawnAccum += dt * spawnRate * (0.75 + Math.random() * 0.5);
            while (particleSpawnAccum >= 1) {
              particleSpawnAccum -= 1;
              spawnProgressParticle(playX, baseY, false, compact);
            }
          } else {
            particleSpawnAccum = 0;
          }
          for (var i = progressParticles.length - 1; i >= 0; i--) {
            var p = progressParticles[i];
            p.life += dt;
            if (p.life >= p.maxLife || p.y < -8 || p.x < -12) {
              progressParticles.splice(i, 1);
              continue;
            }
            p.vx *= Math.exp(-dt * 0.42);
            p.vy *= Math.exp(-dt * 0.38);
            p.x += p.vx * dt;
            p.y += p.vy * dt;
          }
        }

        function updateProgressHoverUI(show, ratio) {
          if (!progressHover || !progressControl) return;
          if (!show || tracks.length === 0) {
            progressHover.classList.remove('is-visible');
            return;
          }
          var dur = getTrackDuration();
          if (dur <= 0) {
            progressHover.classList.remove('is-visible');
            return;
          }
          var rect = progressControl.getBoundingClientRect();
          if (!rect.width) return;
          var clamped = Math.min(1, Math.max(0, ratio));
          var px = clamped * rect.width;
          var edge = Math.min(20, rect.width * 0.25);
          var clampedPx = Math.min(rect.width - edge, Math.max(edge, px));
          progressHover.style.left = clampedPx.toFixed(1) + 'px';
          progressHover.textContent = fmt(clamped * dur);
          progressHover.classList.add('is-visible');
        }

        function burstParticlesAt(ratio) {
          if (!progressCanvas || reduceMotion) return;
          var rect = progressCanvas.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          var compact = rect.height <= 36 || rect.width <= 380;
          var x = Math.max(4, Math.min(rect.width - 2, ratio * rect.width));
          var baseY = rect.height - 4;
          spawnProgressParticle(x, baseY, true, compact);
          progressVisualDirty = true;
          ensureLoop();
        }

        function drawMiniNoteGlyph(ctx, note, drawX, drawY, scale) {
          ctx.save();
          ctx.translate(drawX, drawY);
          ctx.rotate(note.rot + Math.sin(note.life * 3.2 + note.phase) * 0.06);
          ctx.scale(scale, scale);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          if (note.type === 2) {
            /* Beamed eighth-note pair (♫) */
            ctx.save();
            ctx.translate(-1.9, 0.4);
            ctx.rotate(-0.36);
            ctx.beginPath();
            ctx.ellipse(0, 0, 1.65, 1.15, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            ctx.save();
            ctx.translate(1.9, -0.4);
            ctx.rotate(-0.36);
            ctx.beginPath();
            ctx.ellipse(0, 0, 1.65, 1.15, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            ctx.lineWidth = 0.85;
            ctx.beginPath();
            ctx.moveTo(-0.55, 0.1);
            ctx.lineTo(-0.55, -5.8);
            ctx.moveTo(3.25, -0.7);
            ctx.lineTo(3.25, -6.6);
            ctx.stroke();

            ctx.lineWidth = 1.15;
            ctx.beginPath();
            ctx.moveTo(-0.55, -5.75);
            ctx.lineTo(3.25, -6.55);
            ctx.stroke();
          } else {
            /* Tilted oval notehead */
            ctx.save();
            ctx.rotate(-0.38);
            ctx.beginPath();
            ctx.ellipse(0, 0, 1.8, 1.24, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            /* Slender stem */
            ctx.lineWidth = 0.88;
            ctx.beginPath();
            ctx.moveTo(1.45, -0.3);
            ctx.lineTo(1.45, -6.7);
            ctx.stroke();

            /* Graceful curved flag for eighth note (♪) */
            if (note.type === 0) {
              ctx.lineWidth = 0.85;
              ctx.beginPath();
              ctx.moveTo(1.45, -6.65);
              ctx.bezierCurveTo(2.9, -5.9, 4.1, -4.7, 3.35, -2.5);
              ctx.stroke();
            }
          }
          ctx.restore();
        }

        function drawProgressVisual() {
          if (!progressCanvas || !musicProgress || musicProgress.hidden) {
            progressVisualDirty = false;
            return;
          }
          if ((!progressCanvasW || !progressCanvasH) && !measureProgressCanvas()) return;
          var w = progressCanvasW, h = progressCanvasH;
          var dpr = Math.min(2, window.devicePixelRatio || 1);
          var targetW = Math.round(w * dpr);
          var targetH = Math.round(h * dpr);
          if (progressCanvas.width !== targetW || progressCanvas.height !== targetH) {
            progressCanvas.width = targetW;
            progressCanvas.height = targetH;
          }
          var ctx = progressCanvas.getContext('2d');
          if (!ctx) return;
          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          if (progressParticles.length > 0 && !reduceMotion) {
            var colors = readProgressColors();
            for (var pi = 0; pi < progressParticles.length; pi++) {
              var note = progressParticles[pi];
              var t = note.life / note.maxLife;
              var fadeIn = Math.min(1, t / 0.16);
              var topFade = Math.min(1, Math.max(0, (note.y - 2) / 10));
              var alpha = fadeIn * Math.pow(1 - t, 1.45) * topFade * note.peakAlpha;
              if (alpha <= 0.01) continue;
              var sway = Math.sin(note.life * note.swayFreq + note.phase) * note.swayAmp * t;
              var scale = note.scale * (0.92 + 0.14 * Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5));
              var tone = note.inkTone ? colors.muted : colors.accent;
              ctx.fillStyle = tone;
              ctx.strokeStyle = tone;
              ctx.globalAlpha = alpha;
              drawMiniNoteGlyph(ctx, note, note.x + sway, note.y, scale);
            }
          }

          ctx.restore();
          progressVisualDirty = false;
        }
        var progressCanvasW = 0, progressCanvasH = 0;
        function measureProgressCanvas() {
          if (!progressCanvas || !musicProgress || musicProgress.hidden) {
            progressCanvasW = 0;
            progressCanvasH = 0;
            return false;
          }
          var rect = progressCanvas.getBoundingClientRect();
          progressCanvasW = rect.width || 0;
          progressCanvasH = rect.height || 0;
          return progressCanvasW > 0 && progressCanvasH > 0;
        }
        var buffering = false, bufferingTimer = null;
        var audioInput = $('#audioInput');
        var swapTimer1 = null, swapTimer2 = null, swapTimer3 = null;

        function applyBufferingUI(active) {
          buffering = !!active;
          document.body.classList.toggle('is-buffering', buffering);
          if (musicProgress) musicProgress.classList.toggle('is-buffering', buffering);
          if (progressStatus) progressStatus.hidden = !buffering;
        }

        function setBuffering(active) {
          if (!active) {
            if (bufferingTimer) {
              clearTimeout(bufferingTimer);
              bufferingTimer = null;
            }
            if (buffering) applyBufferingUI(false);
            return;
          }
          if (buffering || bufferingTimer) return;
          bufferingTimer = setTimeout(function () {
            bufferingTimer = null;
            if (playing && tracks.length > 0 && !swapping && audioEl.readyState < 3) {
              applyBufferingUI(true);
            }
          }, 140);
        }

        function updateBufferedBar() {
          if (!progressBuffered) return;
          var dur = getTrackDuration();
          if (!tracks[idx] || dur <= 0 || !audioEl.buffered || audioEl.buffered.length === 0) {
            if (lastBufferedPct !== '0%') {
              lastBufferedPct = '0%';
              progressBuffered.style.width = '0%';
            }
            return;
          }
          var end = 0;
          for (var b = 0; b < audioEl.buffered.length; b++) {
            if (audioEl.buffered.start(b) <= elapsed + 0.5 && audioEl.buffered.end(b) > end) {
              end = audioEl.buffered.end(b);
            }
          }
          if (end === 0) end = audioEl.buffered.end(audioEl.buffered.length - 1);
          var pct = (Math.min(1, Math.max(0, end / dur)) * 100).toFixed(2) + '%';
          if (pct !== lastBufferedPct) {
            lastBufferedPct = pct;
            progressBuffered.style.width = pct;
          }
        }

        function getTrackDuration() {
          if (isFinite(audioEl.duration) && audioEl.duration > 0) return audioEl.duration;
          var tr = tracks[idx];
          return (tr && isFinite(tr.dur) && tr.dur > 0) ? tr.dur : 0;
        }

        function renderProgress(displayElapsed, displayDur, force) {
          if (!musicProgress) return;
          var hasTracks = tracks.length > 0;
          musicProgress.hidden = !hasTracks;
          if (!hasTracks) return;
          var safeDur = (isFinite(displayDur) && displayDur > 0) ? displayDur : 0;
          var safeElapsed = Math.max(0, isFinite(displayElapsed) ? displayElapsed : 0);
          if (safeDur > 0 && safeElapsed > safeDur) safeElapsed = safeDur;
          var ratio = safeDur > 0 ? Math.min(1, Math.max(0, safeElapsed / safeDur)) : 0;
          progressRatio = ratio;
          var pctStr = (ratio * 100).toFixed(3) + '%';
          var curStr = fmt(safeElapsed);
          var durStr = safeDur > 0 ? fmt(safeDur) : '--:--';
          if (force || pctStr !== lastProgressPct) {
            lastProgressPct = pctStr;
            if (progressFill) progressFill.style.width = pctStr;
            if (progressThumb) progressThumb.style.left = pctStr;
            if (progressControl) progressControl.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
          }
          if (force || curStr !== lastProgressCurStr || durStr !== lastProgressDurStr) {
            lastProgressCurStr = curStr;
            lastProgressDurStr = durStr;
            if (progressCurrent) progressCurrent.textContent = curStr;
            if (progressDuration) progressDuration.textContent = durStr;
            if (progressControl) progressControl.setAttribute('aria-valuetext', curStr + ' / ' + durStr);
          }
        }

        function seekToRatio(ratio) {
          var dur = getTrackDuration();
          if (!tracks[idx] || dur <= 0) return;
          var clamped = Math.min(1, Math.max(0, ratio));
          var targetTime = clamped * dur;
          elapsed = targetTime;
          if (audioEl.readyState >= 1) {
            try { audioEl.currentTime = targetTime; } catch (e) {}
          }
          renderProgress(elapsed, dur, true);
          burstParticlesAt(clamped);
        }

        if (progressControl) {
          function progressRatioFromEvent(event) {
            var rect = progressControl.getBoundingClientRect();
            if (!rect.width) return 0;
            return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
          }
          progressControl.addEventListener('click', function (event) { event.stopPropagation(); });
          progressControl.addEventListener('pointerenter', function (event) {
            if (event.pointerType === 'touch' || tracks.length === 0) return;
            isHoveringProgress = true;
            updateProgressHoverUI(true, progressRatioFromEvent(event));
          });
          progressControl.addEventListener('pointerleave', function () {
            isHoveringProgress = false;
            if (!isSeekingProgress) updateProgressHoverUI(false, 0);
          });
          progressControl.addEventListener('pointerdown', function (event) {
            if (tracks.length === 0 || swapping) return;
            event.stopPropagation();
            isSeekingProgress = true;
            particleLastX = -1;
            if (musicProgress) musicProgress.classList.add('is-seeking');
            try { progressControl.setPointerCapture(event.pointerId); } catch (err) {}
            seekPreviewRatio = progressRatioFromEvent(event);
            var dur = getTrackDuration();
            renderProgress(seekPreviewRatio * dur, dur, true);
            updateProgressHoverUI(true, seekPreviewRatio);
          });
          progressControl.addEventListener('pointermove', function (event) {
            if (tracks.length === 0) return;
            var ratioNow = progressRatioFromEvent(event);
            if (!isSeekingProgress) {
              if (event.pointerType !== 'touch') {
                isHoveringProgress = true;
                updateProgressHoverUI(true, ratioNow);
              }
              return;
            }
            event.stopPropagation();
            seekPreviewRatio = ratioNow;
            var dur = getTrackDuration();
            renderProgress(seekPreviewRatio * dur, dur, true);
            updateProgressHoverUI(true, seekPreviewRatio);
            if (!reduceMotion && progressCanvas) {
              var seekRect = progressCanvas.getBoundingClientRect();
              var nextX = seekPreviewRatio * seekRect.width;
              if (particleLastX < 0 || Math.abs(nextX - particleLastX) > 42) {
                particleLastX = nextX;
                spawnProgressParticle(nextX, seekRect.height - 4, false, seekRect.height <= 36 || seekRect.width <= 380);
                ensureLoop();
              }
            }
          });
          function finishProgressSeek(event, commit) {
            if (!isSeekingProgress) return;
            event.stopPropagation();
            isSeekingProgress = false;
            particleLastX = -1;
            if (musicProgress) musicProgress.classList.remove('is-seeking');
            try { progressControl.releasePointerCapture(event.pointerId); } catch (err) {}
            if (commit) {
              seekToRatio(progressRatioFromEvent(event));
            } else {
              renderProgress(elapsed, getTrackDuration(), true);
            }
            if (!isHoveringProgress || event.pointerType === 'touch') {
              updateProgressHoverUI(false, 0);
            }
          }
          progressControl.addEventListener('pointerup', function (event) { finishProgressSeek(event, true); });
          progressControl.addEventListener('pointercancel', function (event) { finishProgressSeek(event, false); });
          progressControl.addEventListener('keydown', function (event) {
            if (tracks.length === 0 || swapping) return;
            var dur = getTrackDuration();
            if (dur <= 0) return;
            var nextTime = elapsed;
            if (event.code === 'ArrowRight' || event.code === 'ArrowUp') nextTime += 5;
            else if (event.code === 'ArrowLeft' || event.code === 'ArrowDown') nextTime -= 5;
            else if (event.code === 'PageUp') nextTime += 15;
            else if (event.code === 'PageDown') nextTime -= 15;
            else if (event.code === 'Home') nextTime = 0;
            else if (event.code === 'End') nextTime = dur;
            else return;
            event.preventDefault();
            seekToRatio(nextTime / dur);
          });
        }

        function saveLastTrack(track) {
          if (track && track.id) {
            writeStoredValue(PUBLIC_MUSIC_LAST_TRACK_STORAGE_KEY, track.id);
            removeStoredValue(PUBLIC_MUSIC_LEGACY_TRACK_STORAGE_KEY);
          } else {
            removeStoredValue(PUBLIC_MUSIC_LAST_TRACK_STORAGE_KEY);
            removeStoredValue(PUBLIC_MUSIC_LEGACY_TRACK_STORAGE_KEY);
          }
        }

        var armDragPointerId = null;
        var armDragActive = false;
        var armDragStartX = 0;
        var armDragStartY = 0;
        var armDragStartAngle = 0;
        var armDragStartTheta = REST;
        var armDragTargetTheta = REST;
        var armDragDropOverDisc = false;
        var armSuppressClickUntil = 0;

        if (arm) {
          function normalizeArmDeltaDeg(delta) {
            var d = delta;
            while (d > 180) d -= 360;
            while (d <= -180) d += 360;
            return d;
          }
          function armSvgPoint(event) {
            var svgEl = arm.ownerSVGElement;
            if (!svgEl) return null;
            if (typeof svgEl.getScreenCTM === 'function') {
              var ctm = svgEl.getScreenCTM();
              if (ctm && typeof ctm.inverse === 'function') {
                var inv = ctm.inverse();
                var x = event.clientX * inv.a + event.clientY * inv.c + inv.e;
                var y = event.clientX * inv.b + event.clientY * inv.d + inv.f;
                if (isFinite(x) && isFinite(y)) return { x: x, y: y };
              }
            }
            var rect = svgEl.getBoundingClientRect();
            if (!rect.width || !rect.height) return null;
            return {
              x: ((event.clientX - rect.left) / rect.width) * 600,
              y: ((event.clientY - rect.top) / rect.height) * 600
            };
          }
          function armPointerAngle(event) {
            var pt = armSvgPoint(event);
            if (!pt) return null;
            var baseAngle = Math.atan2(DY0, DX0);
            var ptrAngle = Math.atan2(pt.y - PY, pt.x - PX);
            return normalizeArmDeltaDeg((ptrAngle - baseAngle) * 180 / Math.PI);
          }
          function toggleArmPlayback(event) {
            event.stopPropagation();
            if (performance.now() < armSuppressClickUntil) {
              armSuppressClickUntil = 0;
              return;
            }
            if (!swapping) setPlaying(!playing);
          }
          function onArmPointerDown(event) {
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            if (tracks.length === 0 || swapping || armDragPointerId !== null) return;
            var startAngle = armPointerAngle(event);
            if (startAngle === null) return;
            event.stopPropagation();
            armDragPointerId = event.pointerId;
            armDragActive = false;
            armDragStartX = event.clientX;
            armDragStartY = event.clientY;
            armDragStartAngle = startAngle;
            armDragStartTheta = armTheta;
            armDragTargetTheta = armTheta;
            armDragDropOverDisc = armTheta >= ARM_PLAY_DROP_THRESHOLD;
            try { arm.setPointerCapture(event.pointerId); } catch (err) {}
          }
          function onArmPointerMove(event) {
            if (event.pointerId !== armDragPointerId) return;
            var curAngle = armPointerAngle(event);
            if (curAngle === null) return;
            var deltaAngle = normalizeArmDeltaDeg(curAngle - armDragStartAngle);
            if (!armDragActive) {
              var moveDist = Math.hypot(event.clientX - armDragStartX, event.clientY - armDragStartY);
              var threshold = event.pointerType === 'touch' ? 10 : 7;
              if (moveDist < threshold && Math.abs(deltaAngle) < 1.2) return;
              armDragActive = true;
              armSuppressClickUntil = 0;
              isSeekingProgress = true;
              if (settled) lifted();
              if (mutedUntilNeedleLands) {
                playRequest += 1;
                audioEl.pause();
                audioEl.muted = false;
                mutedUntilNeedleLands = false;
              }
              arm.classList.add('is-dragging');
              if (deck) deck.classList.add('is-arm-dragging');
              if (musicProgress) musicProgress.classList.add('is-seeking');
              ensureLoop();
            }
            event.preventDefault();
            event.stopPropagation();
            var nextTheta = Math.min(THETA_INNER, Math.max(REST, armDragStartTheta + deltaAngle));
            armDragTargetTheta = nextTheta;
            armDragDropOverDisc = nextTheta >= ARM_PLAY_DROP_THRESHOLD;
            var ratio = progressFromTheta(nextTheta);
            seekPreviewRatio = ratio;
            var dur = getTrackDuration();
            renderProgress(ratio * dur, dur, true);
            updateProgressHoverUI(armDragDropOverDisc, armDragDropOverDisc ? ratio : 0);
          }
          function finishArmDrag(event, commit) {
            if (event.pointerId !== armDragPointerId) return;
            try { arm.releasePointerCapture(event.pointerId); } catch (err) {}
            armDragPointerId = null;
            if (!armDragActive) return;
            event.preventDefault();
            event.stopPropagation();
            armSuppressClickUntil = performance.now() + 260;
            armDragActive = false;
            isSeekingProgress = false;
            arm.classList.remove('is-dragging');
            if (deck) deck.classList.remove('is-arm-dragging');
            if (musicProgress) musicProgress.classList.remove('is-seeking');
            updateProgressHoverUI(false, 0);
            if (commit) {
              if (armDragDropOverDisc) {
                var dropRatio = progressFromTheta(armDragTargetTheta);
                seekToRatio(dropRatio);
                if (!playing) setPlaying(true);
              } else if (playing) {
                setPlaying(false);
              } else {
                renderProgress(elapsed, getTrackDuration(), true);
              }
            } else {
              renderProgress(elapsed, getTrackDuration(), true);
            }
            ensureLoop();
          }
          arm.addEventListener('pointerdown', onArmPointerDown);
          arm.addEventListener('pointermove', onArmPointerMove);
          arm.addEventListener('pointerup', function (event) { finishArmDrag(event, true); });
          arm.addEventListener('pointercancel', function (event) { finishArmDrag(event, false); });
          arm.addEventListener('click', toggleArmPlayback);
          arm.addEventListener('keydown', function (event) {
            if (event.code !== 'Enter' && event.code !== 'Space') return;
            event.preventDefault();
            if (event.code === 'Enter') arm.click();
          });
          arm.addEventListener('keyup', function (event) {
            if (event.code !== 'Space') return;
            event.preventDefault();
            arm.click();
          });
        }
  
        function clearSwapTimers() {
          if (swapTimer1) { clearTimeout(swapTimer1); swapTimer1 = null; }
          if (swapTimer2) { clearTimeout(swapTimer2); swapTimer2 = null; }
          if (swapTimer3) { clearTimeout(swapTimer3); swapTimer3 = null; }
          if (mutedUntilNeedleLands) {
            playRequest += 1;
            audioEl.pause();
            audioEl.muted = false;
            mutedUntilNeedleLands = false;
          }
          swapping = false;
          deck.classList.remove('is-swapping');
          discCarrier.style.transition = '';
          discCarrier.style.transform = '';
          discCarrier.style.opacity = '';
          discCarrier.style.filter = '';
        }
  
        function animateDiscEntry(onDone) {
          if (reduceMotion) {
            discCarrier.style.transition = '';
            discCarrier.style.transform = '';
            discCarrier.style.opacity = '';
            discCarrier.style.filter = '';
            if (onDone) onDone();
            return;
          }
          discCarrier.style.transition = 'none';
          discCarrier.style.transform = 'translate(-26%, -16%) rotate(11deg) scale(0.94)';
          discCarrier.style.opacity = '0';
          discCarrier.style.filter = 'drop-shadow(0 18px 22px rgba(20, 19, 18, 0.34))';
          void discCarrier.offsetWidth;
  
          slipSound();
  
          discCarrier.style.transition =
            'transform 0.38s cubic-bezier(0.22, 1, 0.36, 1), ' +
            'opacity 0.28s ease-out, ' +
            'filter 0.38s ease-out';
          discCarrier.style.transform = 'translate(0%, 0%) rotate(0deg) scale(1)';
          discCarrier.style.opacity = '1';
          discCarrier.style.filter = 'drop-shadow(0 2px 4px rgba(20, 19, 18, 0.12))';
  
          swapTimer3 = setTimeout(function () {
            discCarrier.style.transition = '';
            discCarrier.style.transform = '';
            discCarrier.style.opacity = '';
            discCarrier.style.filter = '';
            if (onDone) onDone();
          }, 390);
        }
  
        function swapToTrack(newIdx, autoPlay) {
          if (newIdx < 0 || newIdx >= tracks.length) return;
          if (swapping) return;
          selectedIdx = newIdx;
          saveLastTrack(tracks[newIdx]);
          clearSwapTimers();
  
          if (settled) lifted();
          playing = !!autoPlay;
          syncActiveTrackItems();
          ensureLoop();
          if (playing && initAudio()) resumeAudioContext();
  
          // Prime playback silently in the click handler so the browser grants media
          // playback, then begin audible playback when the needle lands.
          loadTrackSource(newIdx, true);
          if (nativeDocument.hidden) {
            idx = newIdx;
            selectedIdx = idx;
            omega = playing ? 200 : 0;
            recAngle = 0;
            rec.style.transform = 'rotate(0deg)';
            armTheta = playing ? thetaFor(needleD(0)) : REST;
            renderUI();
            if (playing) landed();
            return;
          }
          if (playing) {
            requestAudioPlay(true);
          }
  
          if (reduceMotion || newIdx === idx) {
            idx = newIdx;
            selectedIdx = idx;
            renderUI();
            return;
          }
  
          /* Step 1: Begin swapping — tonearm lifts clear of the vinyl rim while old disc decelerates */
          swapping = true;
          ensureLoop();
          deck.classList.add('is-swapping');
  
          document.body.classList.toggle('is-playing', playing);
          broadcastPlaybackState(false);
  
          var armClearDelay = armTheta > -4 ? 170 : 40;
  
          swapTimer1 = setTimeout(function () {
            /* Step 2: Lift & slide outgoing vinyl off the center spindle */
            discCarrier.style.transition =
              'transform 0.30s cubic-bezier(0.4, 0, 0.85, 0.35), ' +
              'opacity 0.24s ease-in, ' +
              'filter 0.30s ease-out';
            discCarrier.style.transform = 'translate(-34%, 15%) rotate(-13deg) scale(0.93)';
            discCarrier.style.opacity = '0';
            discCarrier.style.filter = 'drop-shadow(0 18px 24px rgba(20, 19, 18, 0.36))';
  
            swapTimer2 = setTimeout(function () {
              /* Step 3: Swap track state, update center label cover art, reset platter angle, and seat new disc */
              idx = newIdx;
              selectedIdx = idx;
              omega = 0;
              recAngle = 0;
              rec.style.transform = 'rotate(0deg)';
              renderUI();
  
              animateDiscEntry(function () {
                swapping = false;
                deck.classList.remove('is-swapping');
              });
            }, 310);
          }, armClearDelay);
        }
  
        /* =========================================================================
           Tracklist Rendering & Upload Management
           ========================================================================= */
        function loadTrackSource(i, resetTime) {
          releaseNextAudio();
          startGuard.stop();
          var tr = tracks[i];
          if (!tr) {
            playRequest += 1;
            audioEl.pause();
            audioEl.removeAttribute('src');
            audioEl.load();
            elapsed = 0;
            return;
          }
          var sourceUrl = resolveTrackSourceUrl(tr.audioUrl);
          var sourceChanged = audioEl.src !== sourceUrl;
          if (sourceChanged) {
            playRequest += 1;
            audioEl.pause();
            audioEl.src = sourceUrl;
          }
          if (resetTime) {
            elapsed = 0;
            // Assigning src already starts a fresh load at zero.
            if (!sourceChanged) {
              try { audioEl.currentTime = 0; } catch (e) {}
            }
          }
          updateBufferedBar();
          renderProgress(elapsed, getTrackDuration(), true);
        }
  
        function resolveCollectionCover(collection, colTracks) {
          if (collection && collection.coverTrackId) {
            var preferred = colTracks.find(function (item) {
              return item.track.id && item.track.id === collection.coverTrackId && item.track.coverUrl;
            });
            if (preferred) return preferred.track.coverUrl;
          }
          var firstWithCover = colTracks.find(function (item) { return Boolean(item.track.coverUrl); });
          return firstWithCover ? firstWithCover.track.coverUrl : null;
        }

        function formatTrackCount(count) {
          return uiLanguage === 'ja' ? count + ' 曲' : count + ' 首';
        }

        function formatCollectionDuration(colTracks) {
          var total = 0;
          var valid = 0;
          colTracks.forEach(function (item) {
            if (item.track && isFinite(item.track.dur) && item.track.dur > 0) {
              total += item.track.dur;
              valid += 1;
            }
          });
          return valid > 0 ? fmt(total) : '';
        }

        function syncTrackDurationUI(trackIndex) {
          var tr = tracks[trackIndex];
          if (!tr || !rowsEl) return;
          var rowDur = rowsEl.querySelector('.track-item[data-track-index="' + trackIndex + '"] .track-dur');
          if (rowDur) rowDur.textContent = fmt(tr.dur);
          if (tr.collectionId) {
            var ctrl = collectionControllers.get(tr.collectionId);
            if (ctrl && ctrl.durEl) {
              var totalStr = formatCollectionDuration(ctrl.items);
              ctrl.durEl.textContent = totalStr;
              ctrl.durEl.hidden = !totalStr;
              if (ctrl.durSepEl) ctrl.durSepEl.hidden = !totalStr;
            }
          }
        }

        function syncCollectionHeaderState(group, colId) {
          var currentTrack = tracks[selectedIdx];
          var isActiveCol = Boolean(currentTrack && currentTrack.collectionId === colId);
          var isOpen = expandedCollections.has(colId);
          var ctrl = collectionControllers.get(colId);
          var isFirstTrackActive = Boolean(
            isActiveCol && ctrl && ctrl.items.length > 0 && ctrl.items[0].globalIndex === selectedIdx
          );
          var wasShowingNow = group.classList.contains('is-showing-now');
          var showNowHint = Boolean(isActiveCol && !isOpen && currentTrack && currentTrack.title);

          group.classList.toggle('is-active-collection', isActiveCol);
          group.classList.toggle('is-first-track-active', isFirstTrackActive);
          group.classList.toggle('is-open', isOpen);
          group.classList.toggle('is-showing-now', showNowHint);

          var subEl = ctrl ? ctrl.subEl : group.querySelector('.collection-sub');
          var nowWrap = ctrl ? ctrl.nowWrap : group.querySelector('.collection-now-playing');
          var nowText = ctrl ? ctrl.nowText : group.querySelector('.collection-now-text');
          if (subEl) {
            subEl.setAttribute('aria-hidden', String(showNowHint));
          }
          if (nowWrap && nowText) {
            nowWrap.setAttribute('aria-hidden', String(!showNowHint));
            if (showNowHint) {
              var nextTitle = currentTrack.title;
              if (nowText.textContent !== nextTitle) {
                nowText.textContent = nextTitle;
                if (wasShowingNow && !reduceMotion && group.isConnected) {
                  nowText.classList.remove('is-swapping');
                  void nowText.offsetWidth;
                  nowText.classList.add('is-swapping');
                }
              }
            }
          }

          var playBtn = ctrl ? ctrl.playBtn : group.querySelector('.collection-play-btn');
          if (playBtn) {
            var isPlayingThis = playing && isActiveCol;
            var label = uiLanguage === 'ja'
              ? (isPlayingThis ? 'コレクションを一時停止' : 'コレクションを再生')
              : (isPlayingThis ? '暂停合集' : '播放合集');
            playBtn.setAttribute('aria-label', label);
            playBtn.setAttribute('aria-pressed', String(isPlayingThis));
          }
        }

        function syncActiveTrackItems() {
          var items = rowsEl.querySelectorAll('.track-item');
          items.forEach(function (li) {
            var trackIndex = Number(li.dataset.trackIndex);
            var isActive = Number.isInteger(trackIndex) && trackIndex === selectedIdx;
            li.classList.toggle('active', isActive);
            var button = li.querySelector('.track-btn');
            if (button) button.setAttribute('aria-current', isActive ? 'true' : 'false');
          });
          var colGroups = rowsEl.querySelectorAll('.collection-group');
          colGroups.forEach(function (group) {
            syncCollectionHeaderState(group, group.dataset.collectionId || '');
          });
        }

        function createTrackListItem(tr, globalIndex, displayIdx) {
          var li = document.createElement('li');
          li.className = 'track-item' + (globalIndex === selectedIdx ? ' active' : '');
          li.dataset.trackIndex = String(globalIndex);
          li.style.setProperty('--track-delay', (Math.min(displayIdx, 10) * 35) + 'ms');

          var thumbHtml = tr.coverUrl
            ? '<img src="' + tr.coverUrl + '" alt="" decoding="async">'
            : '';

          li.innerHTML =
            '<button type="button" class="track-btn" aria-current="' + (globalIndex === selectedIdx ? 'true' : 'false') + '">' +
              '<span class="track-idx">' +
                '<span class="idx-num">' + String(displayIdx + 1).padStart(2, '0') + '</span>' +
                '<span class="eq-bars"><i></i><i></i><i></i></span>' +
              '</span>' +
              '<span class="track-cover-thumb" aria-hidden="true">' + thumbHtml + '</span>' +
              '<span class="track-meta">' +
                '<span class="track-title">' + escapeHtml(tr.title) + '</span>' +
                '<span class="track-sub">' + escapeHtml(tr.sub) + '</span>' +
              '</span>' +
              '<span class="track-dur">' + fmt(tr.dur) + '</span>' +
            '</button>' +
            '<div class="track-actions">' +
              '<button type="button" class="row-icon-btn" data-act="remove" title="' + (uiLanguage === 'ja' ? '曲を削除' : '移除曲目') + '" aria-label="' + (uiLanguage === 'ja' ? '曲を削除' : '移除曲目') + '">×</button>' +
            '</div>';

          li.querySelector('.track-btn').addEventListener('click', function () {
            select(globalIndex);
          });
          li.querySelector('[data-act="remove"]').addEventListener('click', function (e) {
            e.stopPropagation();
            removeTrack(globalIndex);
          });

          return li;
        }

        function smoothRange(value, start, end) {
          if (end <= start) return value >= end ? 1 : 0;
          var t = Math.max(0, Math.min(1, (value - start) / (end - start)));
          return t * t * (3 - 2 * t);
        }

        // Crisp, instant-response ease-out with smooth mechanical settle.
        function collectionEase(t, open) {
          var clamped = Math.max(0, Math.min(1, t));
          return 1 - Math.pow(1 - clamped, open ? 3.1 : 2.9);
        }

        function startCoverFlight(button, list) {
          var thumb = button.querySelector('.collection-cover-thumb');
          var artwork = thumb ? thumb.querySelector('.collection-sleeve') : null;
          var disc = list.querySelector('.track-cover-thumb');
          if (!artwork || !disc) return null;

          // Measure the live hover/entrance offset once, then fly between stable endpoints.
          var start = artwork.getBoundingClientRect();
          button.classList.add('is-cover-moving');
          var sleeve = artwork.getBoundingClientRect();
          var target = disc.getBoundingClientRect();
          if (!sleeve.width || !target.width) {
            button.classList.remove('is-cover-moving');
            return null;
          }

          // Keep one opaque outline in motion. Only the artwork inside it can change.
          var coverVisual = artwork.querySelector('img, .collection-sleeve-empty');
          var trackImage = disc.querySelector('img');
          var coverSrc = (coverVisual && coverVisual.tagName === 'IMG') ? coverVisual.src : '';
          var trackSrc = trackImage ? trackImage.src : '';
          var differentCover = coverSrc !== trackSrc;

          disc.style.visibility = 'hidden';
          if (differentCover && trackImage) {
            trackImage.style.opacity = '0';
            artwork.appendChild(trackImage);
          }

          var dx = target.left + target.width / 2 - sleeve.left - sleeve.width / 2;
          var dy = target.top + target.height / 2 - sleeve.top - sleeve.height / 2;
          var scaleRatio = target.width / sleeve.width;
          var offsetX = start.left - sleeve.left;
          var offsetY = start.top - sleeve.top;

          return {
            update: function (p, bend, offsetWeight) {
              // Offset perpendicular to the line between the two cover centres.
              var x = dx * p - dy * bend + offsetX * offsetWeight;
              var y = dy * p + dx * bend + offsetY * offsetWeight;
              var roundness = smoothRange(p, 0.08, 0.90);

              thumb.style.translate = x.toFixed(2) + 'px ' + y.toFixed(2) + 'px';
              artwork.style.scale = (1 + (scaleRatio - 1) * p).toFixed(4);
              artwork.style.borderRadius = 'calc(' + (3 * (1 - roundness)).toFixed(2) + 'px + ' + (50 * roundness).toFixed(2) + '%)';
              artwork.style.setProperty('--spindle-opacity', smoothRange(p, 0.45, 0.92).toFixed(3));

              if (differentCover) {
                var blend = smoothRange(p, 0.16, 0.80);
                if (trackImage) {
                  trackImage.style.opacity = blend.toFixed(3);
                  if (coverVisual && coverVisual.classList.contains('collection-sleeve-empty')) {
                    coverVisual.style.opacity = (1 - smoothRange(p, 0.40, 0.82)).toFixed(3);
                  }
                } else if (coverVisual) {
                  coverVisual.style.opacity = (1 - blend).toFixed(3);
                }
              }
            },
            remove: function () {
              thumb.style.removeProperty('translate');
              artwork.style.removeProperty('scale');
              artwork.style.removeProperty('border-radius');
              artwork.style.removeProperty('--spindle-opacity');
              if (differentCover) {
                if (coverVisual) coverVisual.style.removeProperty('opacity');
                if (trackImage) {
                  trackImage.style.removeProperty('opacity');
                  disc.appendChild(trackImage);
                }
              }
              disc.style.removeProperty('visibility');
            },
          };
        }

        function playCollection(colId, colTracks) {
          if (swapping || !colTracks || !colTracks.length) return;
          var currentTrack = tracks[selectedIdx];
          if (currentTrack && currentTrack.collectionId === colId) {
            if (selectedIdx === idx) {
              setPlaying(!playing);
            } else {
              swapToTrack(selectedIdx, true);
            }
            return;
          }
          swapToTrack(colTracks[0].globalIndex, true);
        }

        function attachCollectionTracks(group, button, playBtn, col, items, index) {
          var meta = button.querySelector('.collection-meta');
          var list = document.createElement('ol');
          list.className = 'collection-tracks';
          list.id = 'collection-tracks-' + index;
          list.setAttribute('aria-label', col.title);
          button.setAttribute('aria-controls', list.id);
          group.appendChild(list);

          var frame = null;
          var flight = null;
          var coverPosition = 0;
          var coverBend = 0;
          var coverOffsetWeight = 0;
          var titlePosition = 0;

          function ensureChildRows() {
            if (list.childElementCount) return;
            var frag = nativeDocument.createDocumentFragment();
            items.forEach(function (item, position) {
              frag.appendChild(createTrackListItem(item.track, item.globalIndex, position));
            });
            list.appendChild(frag);
          }

          function placeCover(position, bend, titlePos) {
            coverPosition = position;
            coverBend = bend;
            titlePosition = Math.max(0, Math.min(1, titlePos));
            // Strictly monotonic title slide (0 <-> -1) with zero overshoot or rebound.
            meta.style.setProperty('--title-offset', (-titlePosition).toFixed(4));
            if (flight) flight.update(Math.max(0, Math.min(1, position)), bend, coverOffsetWeight);
          }

          function clearFlight() {
            if (flight) flight.remove();
            flight = null;
            button.classList.remove('is-cover-moving');
          }

          function setExpanded(open, animate) {
            if (frame !== null) {
              cancelAnimationFrame(frame);
              frame = null;
              rowsEl.style.removeProperty('--collection-scroll');
            }
            button.setAttribute('aria-expanded', String(open));
            list.inert = !open;
            if (open) {
              expandedCollections.add(col.id);
              ensureChildRows();
            } else {
              expandedCollections.delete(col.id);
            }
            syncCollectionHeaderState(group, col.id);

            function finish() {
              frame = null;
              clearFlight();
              placeCover(open ? 1 : 0, 0, open ? 1 : 0);
              list.hidden = !open;
              if (!open) list.classList.remove('is-revealing');
              list.style.removeProperty('height');
              list.style.removeProperty('opacity');
              rowsEl.style.removeProperty('--collection-scroll');
              syncListEdgeBlur(true);
            }

            if (!animate || reduceMotion) {
              finish();
              return;
            }

            // Read all layout metrics up front to prevent per-frame forced reflows.
            var wasHidden = list.hidden;
            var from = wasHidden ? 0 : list.getBoundingClientRect().height;
            var fromOpacity = wasHidden ? 0 : Number(list.style.opacity || 1);
            var initialScroll = rowsEl.scrollTop;
            // Keep the same row animations alive when a collapse reverses mid-flight.
            if (open && wasHidden) list.classList.add('is-revealing');
            list.hidden = false;
            if (open) list.style.removeProperty('height');
            var to = open ? list.scrollHeight : 0;

            var bounds = rowsEl.getBoundingClientRect();
            var header = button.getBoundingClientRect();
            var firstRowHeight = list.firstElementChild ? list.firstElementChild.offsetHeight : 74;
            var previewHeight = open ? Math.min(to, firstRowHeight * 2) : 0;
            var clientHeight = rowsEl.clientHeight;
            var baseScrollHeight = rowsEl.scrollHeight;
            var maxScroll = Math.max(0, baseScrollHeight - clientHeight);
            var collapsedScrollHeight = open ? (baseScrollHeight - to) : (baseScrollHeight - from);
            var shift = open
              ? Math.max(0, Math.min(
                  maxScroll - initialScroll,
                  header.top - bounds.top - 48,
                  header.bottom + previewHeight + 48 - bounds.bottom
                ))
              : Math.min(0, Math.max(0, maxScroll - from) - initialScroll);

            var fromCover = coverPosition;
            var fromBend = coverBend;
            var fromTitle = titlePosition;
            var distance = Math.max(0.05, open ? 1 - fromCover : fromCover);
            // Asymmetric loop: bow downward on opening (+0.145), return via upper arc (-0.125).
            var arc = (open ? 0.145 : -0.125) * distance;
            var duration = (open ? 285 : 215) * Math.sqrt(distance) + Math.min(45, Math.abs(shift) * 0.18);

            // Reverse in place without remeasuring or swapping the artwork mid-flight.
            if (!flight) {
              flight = startCoverFlight(button, list);
              coverOffsetWeight = open ? 1 : 0;
            }
            var fromOffsetWeight = coverOffsetWeight;

            var lastFrame = performance.now();
            var elapsedMs = 0;

            function step(now) {
              if (disposed || !group.isConnected) {
                clearFlight();
                if (shift) rowsEl.style.removeProperty('--collection-scroll');
                return;
              }
              // A late frame should not skip half the travel as new artwork loads.
              elapsedMs += Math.max(0, Math.min(25, now - lastFrame));
              lastFrame = Math.max(lastFrame, now);
              var t = !duration ? 1 : Math.min(1, elapsedMs / duration);
              var progress = collectionEase(t, open);
              var opacity = open
                ? fromOpacity + (1 - fromOpacity) * smoothRange(progress, 0, 0.80)
                : fromOpacity * Math.pow(1 - progress, 1.55);
              var currentHeight = from + (to - from) * progress;

              list.style.height = currentHeight.toFixed(2) + 'px';
              list.style.opacity = opacity.toFixed(3);

              // On open, title glides left smoothly after the cover drops; on close,
              // title clears swiftly rightward ahead of the upper arc with zero overshoot.
              var titleProgress = open ? Math.pow(progress, 1.35) : (1 - Math.pow(1 - t, 4.4));
              var nextTitle = fromTitle + ((open ? 1 : 0) - fromTitle) * titleProgress;
              var bend = (1 - progress) * (fromBend + 4 * arc * progress);
              coverOffsetWeight = fromOffsetWeight * (1 - progress);
              placeCover(fromCover + ((open ? 1 : 0) - fromCover) * progress, bend, nextTitle);

              var curScroll = initialScroll;
              if (shift) {
                curScroll = initialScroll + shift * progress;
                if (t < 1) rowsEl.style.setProperty('--collection-scroll', curScroll.toFixed(1) + 'px');
                else rowsEl.style.removeProperty('--collection-scroll');
                rowsEl.scrollTop = curScroll;
              }

              if (t < 1) {
                var estMaxScroll = Math.max(0, collapsedScrollHeight + currentHeight - clientHeight);
                syncListEdgeBlurValues(curScroll, estMaxScroll, clientHeight, true);
                frame = requestAnimationFrame(step);
              } else {
                finish();
              }
            }
            step(lastFrame);
          }

          collectionControllers.set(col.id, {
            group: group,
            items: items,
            subEl: group.querySelector('.collection-sub'),
            nowWrap: group.querySelector('.collection-now-playing'),
            nowText: group.querySelector('.collection-now-text'),
            playBtn: playBtn,
            durEl: group.querySelector('.collection-dur'),
            durSepEl: group.querySelector('.collection-dur-sep'),
            setExpanded: setExpanded,
          });

          setExpanded(expandedCollections.has(col.id), false);
          button.addEventListener('click', function () {
            setExpanded(!expandedCollections.has(col.id), true);
          });
          if (playBtn) {
            playBtn.addEventListener('click', function (event) {
              event.stopPropagation();
              playCollection(col.id, items);
            });
          }
        }

        function renderTracklist() {
          collectionControllers.clear();
          var N = tracks.length;
          if (N === 0) {
            expandedCollections.clear();
            emptyDropzone.hidden = false;
            if (musicProgress) musicProgress.hidden = true;
            rowsEl.hidden = true;
            rowsEl.innerHTML = '';
            updateDiscCover();
            syncListEdgeBlur(true);
            return;
          }
  
          emptyDropzone.hidden = true;
          if (musicProgress) musicProgress.hidden = false;
          rowsEl.hidden = false;
          rowsEl.innerHTML = '';

          var topBlur = document.createElement('li');
          topBlur.className = 'track-edge-blur track-edge-blur--top';
          topBlur.setAttribute('aria-hidden', 'true');
          rowsEl.appendChild(topBlur);

          var collectionMap = new Map();
          collections.forEach(function (col) {
            collectionMap.set(col.id, col);
          });
          var collectionTrackGroups = new Map();
          tracks.forEach(function (tr, globalIndex) {
            if (!tr.collectionId || !collectionMap.has(tr.collectionId)) return;
            if (!collectionTrackGroups.has(tr.collectionId)) {
              collectionTrackGroups.set(tr.collectionId, []);
            }
            collectionTrackGroups.get(tr.collectionId).push({ track: tr, globalIndex: globalIndex });
          });

          var renderedCollections = new Set();
          var displayOrder = 0;
          var currentTrack = tracks[selectedIdx];
          var activeColId = currentTrack && currentTrack.collectionId ? currentTrack.collectionId : '';

          tracks.forEach(function (tr, globalIndex) {
            if (tr.collectionId && collectionMap.has(tr.collectionId)) {
              if (renderedCollections.has(tr.collectionId)) return;
              renderedCollections.add(tr.collectionId);
              var col = collectionMap.get(tr.collectionId);
              var colTracks = collectionTrackGroups.get(col.id) || [];
              if (colTracks.length === 0) return;
              var currentIdx = displayOrder++;
              var coverUrl = resolveCollectionCover(col, colTracks);
              var totalDurStr = formatCollectionDuration(colTracks);
              var isActiveCol = Boolean(activeColId && col.id === activeColId);
              var isFirstTrackActive = Boolean(isActiveCol && colTracks[0].globalIndex === selectedIdx);
              var isOpen = expandedCollections.has(col.id);
              var showNowInit = Boolean(isActiveCol && !isOpen && currentTrack && currentTrack.title);
              var initNowTitle = showNowInit ? escapeHtml(currentTrack.title) : '';
              var nowHtml =
                '<span class="collection-now-playing" aria-hidden="' + String(!showNowInit) + '">' +
                  '<span class="collection-now-dot" aria-hidden="true"></span>' +
                  '<span class="collection-now-text">' + initNowTitle + '</span>' +
                '</span>';
              var subSlotHtml = col.subtitle
                ? '<span class="collection-sub-slot">' +
                    '<span class="collection-sub" aria-hidden="' + String(showNowInit) + '">' + escapeHtml(col.subtitle) + '</span>' +
                    nowHtml +
                  '</span>'
                : '<span class="collection-sub-slot is-sub-empty">' +
                    '<span class="collection-sub-collapse">' + nowHtml + '</span>' +
                  '</span>';

              var group = document.createElement('li');
              group.className = 'collection-group'
                + (isActiveCol ? ' is-active-collection' : '')
                + (isFirstTrackActive ? ' is-first-track-active' : '')
                + (isOpen ? ' is-open' : '')
                + (showNowInit ? ' is-showing-now' : '');
              group.dataset.collectionId = col.id;
              group.style.setProperty('--track-delay', (Math.min(currentIdx, 10) * 35) + 'ms');

              var li = document.createElement('div');
              li.className = 'collection-item';
              li.dataset.collectionId = col.id;

              var thumbHtml = coverUrl
                ? '<img src="' + coverUrl + '" alt="" decoding="async">'
                : '<span class="collection-sleeve-empty" aria-hidden="true"></span>';

              li.innerHTML =
                '<button type="button" class="collection-btn">' +
                  '<span class="track-idx">' +
                    '<span class="idx-num">' + String(currentIdx + 1).padStart(2, '0') + '</span>' +
                    '<span class="eq-bars"><i></i><i></i><i></i></span>' +
                  '</span>' +
                  '<span class="collection-cover-thumb" aria-hidden="true">' +
                    '<span class="collection-sleeve">' + thumbHtml + '</span>' +
                  '</span>' +
                  '<span class="collection-meta">' +
                    '<span class="collection-title">' + escapeHtml(col.title) + '</span>' +
                    subSlotHtml +
                  '</span>' +
                  '<span class="collection-tail">' +
                    '<span class="collection-stats">' +
                      '<span class="collection-count">' + escapeHtml(formatTrackCount(colTracks.length)) + '</span>' +
                      '<span class="collection-dur-sep" aria-hidden="true"' + (totalDurStr ? '' : ' hidden') + '>·</span>' +
                      '<span class="collection-dur"' + (totalDurStr ? '' : ' hidden') + '>' + escapeHtml(totalDurStr) + '</span>' +
                    '</span>' +
                    '<span class="collection-play-spacer" aria-hidden="true"></span>' +
                    '<span class="collection-arrow" aria-hidden="true">' +
                      '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 2.4 7.8 6 4.2 9.6"/></svg>' +
                    '</span>' +
                  '</span>' +
                '</button>' +
                '<button type="button" class="collection-play-btn" aria-pressed="false">' +
                  '<svg class="icon-play" viewBox="0 0 12 12" width="10" height="10" stroke="currentColor" stroke-width="1.15" stroke-linejoin="round" aria-hidden="true"><path d="M3.4 2.2 9.6 6 3.4 9.8Z"/></svg>' +
                  '<svg class="icon-pause" viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true"><path d="M4.1 2.6v6.8M7.9 2.6v6.8"/></svg>' +
                '</button>';

              group.appendChild(li);
              // Let a pointer click refocus the same button without keeping its keyboard focus ring.
              li.addEventListener('pointerdown', function (event) {
                var focused = event.target.closest('button:focus-visible');
                if (event.button === 0 && focused) focused.blur();
              });
              attachCollectionTracks(
                group,
                li.querySelector('.collection-btn'),
                li.querySelector('.collection-play-btn'),
                col,
                colTracks,
                currentIdx
              );
              rowsEl.appendChild(group);
              return;
            }

            var singleIdx = displayOrder++;
            rowsEl.appendChild(createTrackListItem(tr, globalIndex, singleIdx));
          });

          var bottomBlur = document.createElement('li');
          bottomBlur.className = 'track-edge-blur track-edge-blur--bottom';
          bottomBlur.setAttribute('aria-hidden', 'true');
          rowsEl.appendChild(bottomBlur);

          updateDiscCover();
          requestAnimationFrame(function () { syncListEdgeBlur(true); });
        }
  
        function renderUI() {
          syncActiveTrackItems();
          document.body.classList.toggle('is-playing', playing && tracks.length > 0);
          broadcastPlaybackState(false);
          if (arm) arm.setAttribute('aria-pressed', String(playing));
          updateDiscCover();
          if (!isSeekingProgress) renderProgress(elapsed, getTrackDuration(), true);
        }

        function broadcastBreath(value) {
          var detail = { type: 'hakune-music-breath', breath: Number(Math.max(0, Math.min(1, value || 0)).toFixed(3)) };
          window.dispatchEvent(new CustomEvent('hakune-music-breath', { detail: detail }));
        }

        function broadcastPlaybackState(force) {
          var isPlayingNow = playing && tracks.length > 0;
          var currentTrack = tracks[idx];
          var title = currentTrack ? currentTrack.title || '' : '';
          var currentIndex = tracks.length > 0 ? idx : -1;
          if (!force && isPlayingNow === lastBroadcastPlaying && title === lastBroadcastTitle && currentIndex === lastBroadcastIndex) return;
          lastBroadcastPlaying = isPlayingNow;
          lastBroadcastTitle = title;
          lastBroadcastIndex = currentIndex;
          window.dispatchEvent(new CustomEvent('hakune-music-playback', {
            detail: { type: 'hakune-music-playback', playing: isPlayingNow, title: title, index: currentIndex },
          }));
          if (!isPlayingNow) broadcastBreath(0);
        }
  
        function setPlaying(v) {
          if (tracks.length === 0) {
            playing = false;
            renderUI();
  
            return;
          }
          playing = v;
          ensureLoop();
          if (v) {
            if (initAudio()) resumeAudioContext();
            loadTrackSource(idx, false);
            if (audioEl.readyState >= 1 && Math.abs((audioEl.currentTime || 0) - elapsed) > 0.25) {
              try { audioEl.currentTime = elapsed; } catch (e) {}
            }
            requestAudioPlay(true);
          } else {
            playRequest += 1;
            if (settled) lifted();
            else audioEl.pause();
            if (mutedUntilNeedleLands) {
              audioEl.muted = false;
              mutedUntilNeedleLands = false;
            }
          }
          renderUI();
        }
  
        function goTo(i) {
          swapToTrack(i, playing);
        }
  
        function select(i) {
          if (swapping) return;
          if (i === idx && !swapping) {
            setPlaying(!playing);
          } else {
            swapToTrack(i, true);
          }
        }
  
        function onEnd() {
          if (repeatOne) {
            elapsed = 0;
            try { audioEl.currentTime = 0; } catch (e) {}
            if (playing && audioEl.paused) requestAudioPlay(false);
            if (nativeDocument.hidden && playing) startGuard.start();
            return;
          }
          var nextIdx = idx < tracks.length - 1 ? idx + 1 : 0;
          var prevColId = tracks[idx] && tracks[idx].collectionId ? tracks[idx].collectionId : '';
          var nextColId = tracks[nextIdx] && tracks[nextIdx].collectionId ? tracks[nextIdx].collectionId : '';
          if (nextColId && nextColId !== prevColId && !expandedCollections.has(nextColId)) {
            var ctrl = collectionControllers.get(nextColId);
            if (ctrl) ctrl.setExpanded(true, !nativeDocument.hidden);
          }
          swapToTrack(nextIdx, true);
        }
  
        function removeTrack(i) {
          clearSwapTimers();
          swapping = false;
          deck.classList.remove('is-swapping');
          discCarrier.style.transition = '';
          discCarrier.style.transform = '';
          discCarrier.style.opacity = '';
          discCarrier.style.filter = '';
  
          var removed = tracks.splice(i, 1)[0];
          if (removed) {
            if (removed.audioUrl) URL.revokeObjectURL(removed.audioUrl);
            if (removed.coverUrl) URL.revokeObjectURL(removed.coverUrl);
          }
  
          if (tracks.length === 0) {
            if (settled) lifted();
            playing = false;
            idx = 0;
            selectedIdx = idx;
            saveLastTrack(null);
            loadTrackSource(-1, true);
            renderTracklist();
            renderUI();
            return;
          }
  
          if (i === idx) {
            if (settled) lifted();
            var nextIdx = Math.min(idx, tracks.length - 1);
            idx = nextIdx;
            selectedIdx = idx;
            saveLastTrack(tracks[idx]);
            loadTrackSource(idx, true);
            renderTracklist();
            renderUI();
            animateDiscEntry();
          } else {
            if (i < idx) idx -= 1;
            selectedIdx = idx;
            renderTracklist();
            renderUI();
          }
        }
  
        function probeAudioDuration(url) {
          return new Promise(function (resolve) {
            var probe = new Audio();
            probe.preload = 'metadata';
            var done = false;
            function finish(val) {
              if (done) return;
              done = true;
              probe.removeAttribute('src');
              probe.load();
              resolve(isFinite(val) && val > 0 ? val : 180);
            }
            probe.addEventListener('loadedmetadata', function () { finish(probe.duration); });
            probe.addEventListener('error', function () { finish(180); });
            setTimeout(function () { finish(180); }, 2500);
            probe.src = url;
          });
        }
  
        function handleAudioFiles(fileList) {
          var files = Array.prototype.slice.call(fileList || []).filter(function (f) {
            return f && (f.type.indexOf('audio/') === 0 || /\.(mp3|flac|wav|m4a|aac|ogg|opus|webm)$/i.test(f.name));
          });
          if (!files.length) return;
  
          var wasEmpty = tracks.length === 0;
  
          Promise.all(files.map(function (file) {
            var audioUrl = URL.createObjectURL(file);
            var baseName = file.name.replace(/\.[^.]+$/, '');
            return Promise.all([
              extractAudioMetadata(file),
              probeAudioDuration(audioUrl)
            ]).then(function (pair) {
              var meta = pair[0];
              var duration = pair[1];
              var coverUrl = meta.cover ? URL.createObjectURL(meta.cover) : null;
              var title = meta.title || baseName;
              var sub = meta.artist ? meta.artist : (uiLanguage === 'ja' ? 'LOCAL AUDIO · ローカル音源' : 'LOCAL AUDIO · 本地音频');
              return {
                title: title,
                sub: sub,
                dur: duration,
                audioUrl: audioUrl,
                coverUrl: coverUrl
              };
            });
          })).then(function (newItems) {
            tracks = tracks.concat(newItems);
            if (wasEmpty) {
              idx = 0;
              loadTrackSource(0, true);
              renderTracklist();
              renderUI();
              swapping = true;
              deck.classList.add('is-swapping');
              setPlaying(true);
              animateDiscEntry(function () {
                swapping = false;
                deck.classList.remove('is-swapping');
              });
            } else {
              renderTracklist();
              renderUI();
            }
          });
        }
  
        /* Film/Vinyl Crackle Sound Effect Toggle */
        var fxToggle = $('#noiseToggle');
        var noiseRange = $('#noiseLevel');
        var drawerVolumeControl = $('#drawerVolumeControl');
        var drawerVolumeFill = $('#drawerVolumeFill');
        var drawerVolumeThumb = $('#drawerVolumeThumb');
        var drawerVolumeValue = $('#drawerVolumeValue');
        var noiseFader = $('#noiseFaderControl');
        var noiseFaderFill = $('#noiseFaderFill');
        var noiseFaderThumb = $('#noiseFaderThumb');
        function setVolume(value) {
          volumeLevel = Math.min(1, Math.max(0, value));
          var percentage = Math.round(volumeLevel * 100);
          drawerVolumeFill.style.width = percentage + '%';
          drawerVolumeThumb.style.left = percentage + '%';
          drawerVolumeValue.textContent = percentage === 0 ? (uiLanguage === 'ja' ? 'ミュート' : '静音') : percentage + '%';
          drawerVolumeValue.classList.toggle('is-active', percentage === 0);
          drawerVolumeControl.setAttribute('aria-valuenow', String(percentage));
          if (ac && master) {
            audioEl.volume = 1;
            master.gain.setTargetAtTime(volumeLevel, ac.currentTime, 0.015);
          } else {
            audioEl.volume = volumeLevel;
          }
        }
        function renderNoiseFader() {
          var percentage = Number(noiseRange.value);
          noiseFaderFill.style.width = percentage + '%';
          noiseFaderThumb.style.left = percentage + '%';
          noiseFader.setAttribute('aria-valuenow', String(percentage));
        }
        function setCrackleIntensity(value) {
          noiseLevel = Math.min(1, Math.max(0, value));
          var percentage = Math.round(noiseLevel * 100);
          noiseRange.value = String(percentage);
          renderNoiseFader();
          $('#noiseValue').textContent = percentage + '%';
          if (ac && cGain) {
            cGain.gain.setTargetAtTime(fxEnabled && settled ? noiseLevel : 0, ac.currentTime, 0.06);
          }
        }
        function bindDrawerSlider(element, onChange) {
          var dragging = false;
          function ratioFromEvent(event) {
            var rect = element.getBoundingClientRect();
            if (!rect.width) return 0;
            return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
          }
          element.addEventListener('click', function (event) { event.stopPropagation(); });
          element.addEventListener('pointerdown', function (event) {
            if (element.getAttribute('aria-disabled') === 'true') return;
            event.stopPropagation();
            dragging = true;
            try { element.setPointerCapture(event.pointerId); } catch (err) {}
            onChange(ratioFromEvent(event));
          });
          element.addEventListener('pointermove', function (event) {
            if (!dragging) return;
            event.stopPropagation();
            onChange(ratioFromEvent(event));
          });
          function stopDrag(event) {
            if (!dragging) return;
            event.stopPropagation();
            dragging = false;
            try { element.releasePointerCapture(event.pointerId); } catch (err) {}
          }
          element.addEventListener('pointerup', stopDrag);
          element.addEventListener('pointercancel', stopDrag);
          element.addEventListener('keydown', function (event) {
            if (element.getAttribute('aria-disabled') === 'true') return;
            var current = Number(element.getAttribute('aria-valuenow')) / 100;
            if (event.code === 'ArrowRight' || event.code === 'ArrowUp') current += 0.05;
            else if (event.code === 'ArrowLeft' || event.code === 'ArrowDown') current -= 0.05;
            else return;
            event.preventDefault();
            onChange(Math.min(1, Math.max(0, current)));
          });
        }
        bindDrawerSlider(drawerVolumeControl, setVolume);
        bindDrawerSlider(noiseFader, setCrackleIntensity);
        setVolume(volumeLevel);
        renderNoiseFader();
        var drawerToggle = $('#drawerToggle');
        var drawerPanel = $('#drawerPanel');
        var archiveStage = document.querySelector('.archive-stage');
        var EDGE_FADE_WEIGHTS = [1, 0.94, 0.78, 0.50, 0.22, 0.06];
        var EDGE_FADE_TOP_RANGE = 56;
        var EDGE_FADE_BOTTOM_RANGE = 56;
        var EDGE_FADE_TAU = 0.065;
        var edgeFadeState = {
          top: 0,
          bottom: 0,
          targetTop: 0,
          targetBottom: 0,
          initialized: false,
          rafId: null,
          lastTime: 0,
        };
        function edgeFadeProgress(distance, range) {
          if (distance <= 0.5 || range <= 0) return 0;
          var t = Math.min(1, (distance - 0.5) / range);
          return t * t * (3 - 2 * t);
        }
        function clearListEdgeBlurProps() {
          if (!rowsEl) return;
          rowsEl.classList.remove('has-top-blur', 'has-bottom-blur');
          rowsEl.style.removeProperty('--top-fade');
          rowsEl.style.removeProperty('--bottom-fade');
          for (var i = 0; i < EDGE_FADE_WEIGHTS.length; i++) {
            rowsEl.style.removeProperty('--top-alpha-' + i);
            rowsEl.style.removeProperty('--bottom-alpha-' + i);
          }
        }
        var cachedRowsClientHeight = 0;
        function applyListEdgeBlur(topStrength, bottomStrength, clientHeight) {
          if (!rowsEl) return;
          var hasTop = topStrength > 0.001;
          var hasBottom = bottomStrength > 0.001;
          var ch = clientHeight > 0 ? clientHeight : (cachedRowsClientHeight || rowsEl.clientHeight);
          var maxEdge = Math.max(0, ch * 0.42);
          var topMax = Math.min(48, maxEdge);
          var bottomMax = Math.min(48, maxEdge);
          var topHeight = hasTop ? topMax * Math.sqrt(topStrength) : 0;
          var bottomHeight = hasBottom ? bottomMax * Math.sqrt(bottomStrength) : 0;

          rowsEl.classList.toggle('has-top-blur', hasTop);
          rowsEl.classList.toggle('has-bottom-blur', hasBottom);
          rowsEl.style.setProperty('--top-fade', topHeight.toFixed(1) + 'px');
          rowsEl.style.setProperty('--bottom-fade', bottomHeight.toFixed(1) + 'px');
          for (var i = 0; i < EDGE_FADE_WEIGHTS.length; i++) {
            var weight = EDGE_FADE_WEIGHTS[i];
            rowsEl.style.setProperty('--top-alpha-' + i, (hasTop ? Math.max(0, 1 - weight) : 1).toFixed(3));
            rowsEl.style.setProperty('--bottom-alpha-' + i, (hasBottom ? Math.max(0, 1 - weight) : 1).toFixed(3));
          }
        }
        function stepListEdgeBlur(now) {
          edgeFadeState.rafId = null;
          if (disposed || !rowsEl || rowsEl.hidden) return;
          var dt = Math.min(0.05, Math.max(0.001, (now - edgeFadeState.lastTime) / 1000));
          edgeFadeState.lastTime = now;
          var blend = 1 - Math.exp(-dt / EDGE_FADE_TAU);
          edgeFadeState.top += (edgeFadeState.targetTop - edgeFadeState.top) * blend;
          edgeFadeState.bottom += (edgeFadeState.targetBottom - edgeFadeState.bottom) * blend;
          if (Math.abs(edgeFadeState.targetTop - edgeFadeState.top) <= 0.002) {
            edgeFadeState.top = edgeFadeState.targetTop;
          }
          if (Math.abs(edgeFadeState.targetBottom - edgeFadeState.bottom) <= 0.002) {
            edgeFadeState.bottom = edgeFadeState.targetBottom;
          }
          applyListEdgeBlur(edgeFadeState.top, edgeFadeState.bottom, cachedRowsClientHeight);
          if (edgeFadeState.top !== edgeFadeState.targetTop || edgeFadeState.bottom !== edgeFadeState.targetBottom) {
            edgeFadeState.rafId = requestAnimationFrame(stepListEdgeBlur);
          }
        }
        function syncListEdgeBlurValues(st, maxScroll, clientHeight, immediate) {
          if (clientHeight <= 0) return;
          cachedRowsClientHeight = clientHeight;
          var remain = Math.max(0, maxScroll - st);
          edgeFadeState.targetTop = edgeFadeProgress(st, EDGE_FADE_TOP_RANGE);
          edgeFadeState.targetBottom = edgeFadeProgress(remain, EDGE_FADE_BOTTOM_RANGE);

          var snap = immediate === true || reduceMotion || !edgeFadeState.initialized;
          edgeFadeState.initialized = true;
          if (snap) {
            if (edgeFadeState.rafId !== null) {
              cancelAnimationFrame(edgeFadeState.rafId);
              edgeFadeState.rafId = null;
            }
            edgeFadeState.top = edgeFadeState.targetTop;
            edgeFadeState.bottom = edgeFadeState.targetBottom;
            applyListEdgeBlur(edgeFadeState.top, edgeFadeState.bottom, clientHeight);
            return;
          }

          if (edgeFadeState.top === edgeFadeState.targetTop && edgeFadeState.bottom === edgeFadeState.targetBottom) {
            applyListEdgeBlur(edgeFadeState.top, edgeFadeState.bottom, clientHeight);
            return;
          }

          if (edgeFadeState.rafId === null) {
            edgeFadeState.lastTime = performance.now();
            edgeFadeState.rafId = requestAnimationFrame(stepListEdgeBlur);
          }
        }
        function syncListEdgeBlur(immediate) {
          if (!rowsEl || rowsEl.hidden) {
            if (edgeFadeState.rafId !== null) {
              cancelAnimationFrame(edgeFadeState.rafId);
              edgeFadeState.rafId = null;
            }
            edgeFadeState.top = 0;
            edgeFadeState.bottom = 0;
            edgeFadeState.targetTop = 0;
            edgeFadeState.targetBottom = 0;
            edgeFadeState.initialized = false;
            clearListEdgeBlurProps();
            return;
          }
          var clientHeight = rowsEl.clientHeight;
          if (clientHeight <= 0) return;
          var st = rowsEl.scrollTop;
          var maxScroll = Math.max(0, rowsEl.scrollHeight - clientHeight);
          syncListEdgeBlurValues(st, maxScroll, clientHeight, immediate);
        }
        function handleListScroll() { syncListEdgeBlur(false); }
        function handleListLayoutSync() {
          syncListEdgeBlur(true);
          measureProgressCanvas();
          progressVisualDirty = true;
          drawProgressVisual();
        }
        var listResizeObserver = null;
        if (rowsEl) {
          rowsEl.addEventListener('scroll', handleListScroll, { passive: true });
          if (typeof ResizeObserver === 'function') {
            listResizeObserver = new ResizeObserver(handleListLayoutSync);
            listResizeObserver.observe(rowsEl);
            if (progressControl) listResizeObserver.observe(progressControl);
          }
        }
        window.addEventListener('resize', handleListLayoutSync, { passive: true });
        drawerToggle.addEventListener('click', function () {
          var open = !archiveStage.classList.contains('has-drawer');
          archiveStage.classList.toggle('has-drawer', open);
          drawerToggle.setAttribute('aria-expanded', String(open));
          drawerPanel.inert = !open;
        });
        $('#repeatToggle').addEventListener('click', function (event) {
          repeatOne = !repeatOne;
          if (repeatOne) releaseNextAudio();
          audioEl.loop = repeatOne;
          event.currentTarget.setAttribute('aria-checked', String(repeatOne));
          event.currentTarget.classList.toggle('is-on', repeatOne);
        });
        function setFx(v) {
          fxEnabled = !!v;
          fxToggle.setAttribute('aria-checked', fxEnabled ? 'true' : 'false');
          fxToggle.classList.toggle('is-on', fxEnabled);
          noiseFader.classList.toggle('is-disabled', !fxEnabled);
          noiseRange.disabled = !fxEnabled;
          noiseFader.setAttribute('aria-disabled', String(!fxEnabled));
          if (ac && cGain) {
            cGain.gain.setTargetAtTime(fxEnabled && settled ? noiseLevel : 0, ac.currentTime, 0.06);
          }
        }
        setFx(fxEnabled);
        fxToggle.addEventListener('click', function () {
          setFx(!fxEnabled);
          writeStoredValue(PUBLIC_MUSIC_NOISE_STORAGE_KEY, fxEnabled ? 'on' : 'off');
        });
  
        /* Deck Click & Keyboard Controls */
        deck.addEventListener('click', function (event) {
          if (!event.target.closest('#rec')) return;
          if (swapping) return;
          setPlaying(!playing);
        });
        discCarrier.addEventListener('keydown', function (event) {
          if (event.code !== 'Space' && event.code !== 'Enter') return;
          event.preventDefault();
          event.stopPropagation();
          if (!swapping) setPlaying(!playing);
        });
  
        /* Smooth 60fps Mechanical Turntable & Tonearm Animation Loop (on-demand) */
        var last = performance.now();
        var loopRafId = null;
        var disposed = false;

        function ensureLoop() {
          if (disposed || loopRafId !== null) return;
          last = performance.now();
          loopRafId = requestAnimationFrame(frame);
        }

        function frame(now) {
          loopRafId = null;
          if (disposed) return;
          var dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
          last = now;
  
          var activePlay = playing && tracks.length > 0 && !swapping;
          var targetBreath = 0;
          if (activePlay && !reduceMotion && musicAnalyser && analyserData) {
            musicAnalyser.getByteTimeDomainData(analyserData);
            var sumSquares = 0;
            for (var sampleIndex = 0; sampleIndex < analyserData.length; sampleIndex++) {
              var sample = (analyserData[sampleIndex] - 128) / 128;
              sumSquares += sample * sample;
            }
            targetBreath = Math.min(1, Math.sqrt(sumSquares / analyserData.length) * 5.2);
          }
          var innerBreathRate = targetBreath > innerBreath ? 0.11 : 0.32;
          var outerBreathRate = targetBreath > outerBreath ? 0.38 : 0.58;
          innerBreath += (targetBreath - innerBreath) * (1 - Math.exp(-dt / innerBreathRate));
          outerBreath += (targetBreath - outerBreath) * (1 - Math.exp(-dt / outerBreathRate));
          if (activePlay && now - lastBreathPost >= 33) {
            lastBreathPost = now;
            broadcastBreath(innerBreath);
          }
          if (guideArcsEl && !reduceMotion) {
            guideArcsEl.style.setProperty('--guide-inner-scale', (1 + innerBreath * 0.055).toFixed(4));
            guideArcsEl.style.setProperty('--guide-outer-scale', (1 + outerBreath * 0.09).toFixed(4));
            guideArcsEl.style.setProperty('--guide-inner-opacity', (0.6 + innerBreath * 0.32).toFixed(3));
            guideArcsEl.style.setProperty('--guide-outer-opacity', (0.35 + outerBreath * 0.4).toFixed(3));
          }
          var audioReady = audioEl.readyState >= 3 || (!audioEl.paused && audioEl.currentTime > 0);
          if (activePlay && !audioReady) setBuffering(true);
          else if (!activePlay || audioReady) setBuffering(false);

          var targetOmega = activePlay ? (audioReady ? 200 : 100) : 0;
          var omegaTau = activePlay ? (audioReady ? 0.45 : 0.72) : 0.65;
          omega += (targetOmega - omega) * (1 - Math.exp(-dt / omegaTau));
          var liveRpm = omega / 6;
          var rpmStr = liveRpm < 0.05 ? '0.0' : (Math.abs(liveRpm - 33.333) < 0.08 ? '33.3' : liveRpm.toFixed(1));
          if (plinthRpmVal && rpmStr !== lastRpmStr) {
            lastRpmStr = rpmStr;
            plinthRpmVal.textContent = rpmStr;
          }
          recAngle = (recAngle + omega * dt) % 360;
          rec.style.transform = 'rotate(' + recAngle.toFixed(2) + 'deg)';
          var rad = recAngle * Math.PI / 180;
          shimmer.style.transform = 'rotate(' + (Math.sin(rad) * 1.6).toFixed(2) + 'deg)';
  
          if (!isSeekingProgress && settled && !audioEl.paused) {
            elapsed = audioEl.currentTime || 0;
          }
  
          var curTrack = tracks[idx];
          var trackDur = getTrackDuration();
          var dur = trackDur > 0 ? trackDur : 180;
          var p = Math.min(1, Math.max(0, elapsed / dur));
          if (!isSeekingProgress) {
            renderProgress(elapsed, trackDur, false);
          }
          if (progressCanvas && musicProgress && !musicProgress.hidden) {
            var emittingParticles = activePlay && settled && !audioEl.paused && !isSeekingProgress;
            if (emittingParticles || progressParticles.length > 0 || progressVisualDirty) {
              if (progressCanvasW > 0 && progressCanvasH > 0 || measureProgressCanvas()) {
                stepProgressParticles(dt, emittingParticles, progressCanvasW, progressCanvasH);
              }
              drawProgressVisual();
            }
          }
          var target = armDragActive ? armDragTargetTheta : (activePlay ? thetaFor(needleD(p)) : REST);
          var diff = target - armTheta;
          if (Math.abs(diff) < 0.04) {
            armTheta = target;
          } else {
            var rate = armDragActive ? 28 : (activePlay ? 3.8 : (swapping ? 7.2 : 5.2));
            var stepArm = diff * (1 - Math.exp(-dt * rate));
            var minStep = (armDragActive ? 0 : (activePlay ? 3.5 : (swapping ? 11.0 : 7.5))) * dt;
            if (Math.abs(stepArm) < minStep) {
              stepArm = Math.sign(diff) * Math.min(Math.abs(diff), minStep);
            }
            armTheta += stepArm;
          }
  
          var near = !armDragActive && activePlay && Math.abs(target - armTheta) < 0.35 && (settled || audioReady);
          if (near && !settled) landed();
          else if ((!activePlay || armDragActive) && settled) lifted();
  
          /* Lift visibly higher while dragging, or lift while traversing / swapping / buffering */
          var liftT = armDragActive
            ? 1.15
            : (activePlay
                ? ((!settled && !audioReady && Math.abs(diff) < 1.5)
                    ? 0.55
                    : Math.min(1, Math.max(0, (Math.abs(diff) - 0.35) / 5)))
                : ((Math.abs(diff) > 1.2 || swapping) ? 1 : 0.22));
          lift += (liftT - lift) * (1 - Math.exp(-dt * (armDragActive ? 14 : (activePlay ? 7.5 : 9.5))));
  
          arm.style.transform = 'rotate(' + armTheta.toFixed(3) + 'deg)';
          armSh.style.transform =
            'translate(' + (3 + lift * 14).toFixed(2) + 'px,' + (5 + lift * 22).toFixed(2) + 'px) ' +
            'rotate(' + armTheta.toFixed(3) + 'deg)';
          armSh.setAttribute('opacity', (0.30 - lift * 0.12).toFixed(3));

          var isIdle = !activePlay && !swapping && !settled && !armDragActive
            && Math.abs(omega) < 0.05
            && Math.abs(target - armTheta) < 0.04
            && Math.abs(liftT - lift) < 0.005
            && innerBreath < 0.002
            && outerBreath < 0.002
            && progressParticles.length === 0
            && !progressVisualDirty;
          if (!isIdle) {
            loopRafId = requestAnimationFrame(frame);
          } else {
            omega = 0;
            innerBreath = 0;
            outerBreath = 0;
          }
        }
  
        function handleVisibilityChange() {
          if (!nativeDocument.hidden) {
            if (playing && !audioEl.paused) resumeAudioContext();
            startGuard.update();
            return;
          }
          if (playing && tracks.length > 0 && (swapping || !settled || mutedUntilNeedleLands)) {
            var targetIdx = selectedIdx;
            clearSwapTimers();
            idx = targetIdx;
            selectedIdx = idx;
            var curTrack = tracks[idx];
            var dur = (curTrack && isFinite(curTrack.dur) && curTrack.dur > 0) ? curTrack.dur : 180;
            var p = Math.min(1, Math.max(0, elapsed / dur));
            omega = 200;
            armTheta = thetaFor(needleD(p));
            renderUI();
            landed();
          } else if (playing && settled) {
            startGuard.start();
          }
        }
        nativeDocument.addEventListener('visibilitychange', handleVisibilityChange);

        musicRoot.addEventListener("hakune-music-message", function (event) {
          var data = event.detail || {};
          if (data.type === "hakune-music-dispose") {
            releaseNextAudio();
            discCover.dispose();
            disposed = true;
            clearSwapTimers();
            lifted();
            collectionControllers.clear();
            if (loopRafId !== null) {
              cancelAnimationFrame(loopRafId);
              loopRafId = null;
            }
            if (bufferingTimer) {
              clearTimeout(bufferingTimer);
              bufferingTimer = null;
            }
            if (edgeFadeState.rafId !== null) {
              cancelAnimationFrame(edgeFadeState.rafId);
              edgeFadeState.rafId = null;
            }
            if (rowsEl) {
              rowsEl.removeEventListener('scroll', handleListScroll);
            }
            if (listResizeObserver) {
              listResizeObserver.disconnect();
              listResizeObserver = null;
            }
            window.removeEventListener('resize', handleListLayoutSync);
            nativeDocument.removeEventListener('visibilitychange', handleVisibilityChange);
            return;
          }
          if (data.type === "hakune-music-language") {
            applyMusicLanguage(data.language);
            return;
          }
          if (data.type === "hakune-music-theme") {
            document.documentElement.dataset.themeMode = data.mode === "dark" ? "dark" : "light";
            progressThemeDirty = true;
            progressVisualDirty = true;
            drawProgressVisual();
            return;
          }
          if (data.type === "hakune-music-prepare") {
            rowsEl.classList.remove('is-view-static');
            document.documentElement.classList.remove('music-motion-ready');
            var prepareSelectors = ['.turntable-stage', '.music-index-heading', '.music-progress', '.music-index-tools', '#emptyDropzone', '#rows'];
            prepareSelectors.forEach(function (selector) {
              var element = document.querySelector(selector);
              if (!element || element.hidden) return;
              element.classList.add('reveal', 'is-motion-pending');
              element.classList.remove('is-visible');
            });
            return;
          }
          if (data.type === "hakune-music-enter" || data.type === "hakune-music-enter-turntable" || data.type === "hakune-music-enter-index") {
            var selectors = data.type === "hakune-music-enter-turntable"
              ? ['.turntable-stage']
              : (data.type === "hakune-music-enter-index"
                ? ['.music-index-heading', '.music-progress', '.music-index-tools', '#emptyDropzone', '#rows']
                : ['.turntable-stage', '.music-index-heading', '.music-progress', '.music-index-tools', '#emptyDropzone', '#rows']);
            var elements = selectors.map(function (selector) { return document.querySelector(selector); }).filter(function (element) { return element && !element.hidden; });
            elements.forEach(function (element, index) {
              element.classList.add('reveal', 'is-motion-pending');
              element.classList.remove('is-visible');
              element.style.transitionDelay = (index * 45) + 'ms';
            });
            document.documentElement.classList.add('music-motion-ready');
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
              elements.forEach(function (element) { element.classList.remove('is-motion-pending'); element.classList.add('is-visible'); });
              syncListEdgeBlur(true);
            } else {
              requestAnimationFrame(function () {
                syncListEdgeBlur(true);
                requestAnimationFrame(function () {
                  elements.forEach(function (element) {
                    element.classList.remove('is-motion-pending');
                    element.classList.add('is-visible');
                  });
                  syncListEdgeBlur(true);
                });
              });
            }
            return;
          }
          if (data.type !== "hakune-music-tracks") return;
          var nextCollections = (data.collections || []).map(function (col) {
            return {
              id: String(col && col.id || '').trim(),
              title: String(col && col.title || '').trim(),
              subtitle: String(col && col.subtitle || '').trim(),
              coverTrackId: String(col && col.coverTrackId || '').trim(),
            };
          }).filter(function (col) { return col.id && col.title; });
          var validColIdSet = new Set(nextCollections.map(function (col) { return col.id; }));
          var nextTracks = (data.tracks || []).map(function (track) {
            var colId = String(track && track.collectionId || '').trim();
            return {
              id: track.id || '',
              title: track.title || "",
              sub: track.artist || "HAKUNE ARCHIVE",
              dur: Number(track.duration) || 180,
              audioUrl: track.src,
              ...musicCovers(track.coverSrc),
              collectionId: colId && validColIdSet.has(colId) ? colId : '',
            };
          });
          // Studio may resend the same library with fresh array references.
          var snapshot = JSON.stringify([nextCollections, nextTracks]);
          if (snapshot === lastLibrarySnapshot) return;
          lastLibrarySnapshot = snapshot;
          collections = nextCollections;
          tracks = nextTracks;
          expandedCollections.forEach(function (id) {
            if (!validColIdSet.has(id)) expandedCollections.delete(id);
          });
          var lastTrackId = readStoredValue(PUBLIC_MUSIC_LAST_TRACK_STORAGE_KEY, '');
          var lastTrackUrl = readStoredValue(PUBLIC_MUSIC_LEGACY_TRACK_STORAGE_KEY, '');
          var restoredIndex = tracks.findIndex(function (track) { return track.id && track.id === lastTrackId; });
          if (restoredIndex < 0 && lastTrackUrl) restoredIndex = tracks.findIndex(function (track) { return track.audioUrl === lastTrackUrl; });
          idx = restoredIndex >= 0 ? restoredIndex : 0; selectedIdx = idx; playing = false; swapping = false;
          if (tracks.length) saveLastTrack(tracks[idx]);
          if (rowsEl && rowsEl.classList.contains('is-visible')) {
            rowsEl.classList.add('is-view-static');
          }
          loadTrackSource(tracks.length ? idx : -1, true); renderTracklist(); renderUI();
        });
        renderTracklist();
        renderUI();
        ensureLoop();
  
      })();
}
