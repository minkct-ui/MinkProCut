// Đọc file .zip ngay trong trình duyệt (không cần thư viện): đọc mục lục ở cuối file, giải nén từng mục theo yêu cầu bằng
// DecompressionStream('deflate-raw'). Chỉ đọc đúng phần cần nên zip vài GB vẫn mở được; hỗ trợ zip64 (Google Drive hay tạo).
const u16 = (v, o) => v.getUint16(o, true), u32 = (v, o) => v.getUint32(o, true), u64 = (v, o) => Number(v.getBigUint64(o, true));

/** Trả về mảng { name, size, method, read():Promise<Blob> } cho các mục là file (bỏ thư mục, mục mã hoá, rác macOS) */
export async function listZip(file) {
  const tailLen = Math.min(file.size, 70000);
  const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
  let e = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Không phải file .zip hợp lệ');
  let total = u16(tail, e + 10), cdSize = u32(tail, e + 12), cdOff = u32(tail, e + 16);
  if (total === 0xffff || cdOff === 0xffffffff || cdSize === 0xffffffff) { // zip64
    const loc = e - 20;
    if (loc < 0 || u32(tail, loc) !== 0x07064b50) throw new Error('Zip64 không đọc được');
    const off64 = u64(tail, loc + 8);
    const z = new DataView(await file.slice(off64, off64 + 56).arrayBuffer());
    if (u32(z, 0) !== 0x06064b50) throw new Error('Zip64 không đọc được');
    total = u64(z, 32); cdSize = u64(z, 40); cdOff = u64(z, 48);
  }
  const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const bytes = new Uint8Array(cd.buffer);
  const out = []; let p = 0;
  for (let n = 0; n < total && p + 46 <= cd.byteLength; n++) {
    if (u32(cd, p) !== 0x02014b50) break;
    const flags = u16(cd, p + 8), method = u16(cd, p + 10);
    let csize = u32(cd, p + 20), usize = u32(cd, p + 24), loff = u32(cd, p + 42);
    const nl = u16(cd, p + 28), el = u16(cd, p + 30), cl = u16(cd, p + 32);
    const name = new TextDecoder('utf-8').decode(bytes.subarray(p + 46, p + 46 + nl));
    // trường mở rộng zip64: chỉ có giá trị cho những trường bằng 0xFFFFFFFF, theo thứ tự usize, csize, offset
    for (let q = p + 46 + nl, end = q + el; q + 4 <= end;) {
      const id = u16(cd, q), sz = u16(cd, q + 2);
      if (id === 1) { let r = q + 4; if (usize === 0xffffffff) { usize = u64(cd, r); r += 8; } if (csize === 0xffffffff) { csize = u64(cd, r); r += 8; } if (loff === 0xffffffff) loff = u64(cd, r); }
      q += 4 + sz;
    }
    p += 46 + nl + el + cl;
    if (name.endsWith('/') || /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db)/i.test(name) || (flags & 1)) continue;
    out.push({
      name, size: usize, method,
      async read() {
        const lh = new DataView(await file.slice(loff, loff + 30).arrayBuffer());
        if (u32(lh, 0) !== 0x04034b50) throw new Error('Mục zip hỏng: ' + name);
        const start = loff + 30 + u16(lh, 26) + u16(lh, 28);
        const raw = file.slice(start, start + csize);
        if (method === 0) return raw;
        if (method !== 8) throw new Error('Kiểu nén zip chưa hỗ trợ (' + method + ')');
        return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
      },
    });
  }
  return out;
}
