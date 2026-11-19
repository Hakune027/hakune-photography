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

export { extractAudioMetadata };
