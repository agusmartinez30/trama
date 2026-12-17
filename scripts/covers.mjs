// Original ribbon artwork. Each cubic describes an edge in the 900 x 270 canvas.
import { deflateSync, crc32 } from 'node:zlib'
import { writeFileSync } from 'node:fs'
const scenes = [
  [
    ['a6caff', '7388fc', '3661ff'],
    [[215, 130, -250, 105], 'd7eaff', '86a6ff', '324be6'],
    [[296, 35, 72, -120], '839dff', '3f5df6', '1723c6'],
    [[360, -50, 340, -100], '526ffb', '2337d3', '15108b'],
    [[490, -25, 536, 27], '737eff', '455bfa', '253dd3'],
    [[480, 220, 537, 104], 'b4d9ff', '7794ff', '2937d2'],
  ],
  [
    ['ffb577', 'ffdac3', 'fff1d7'],
    [[-120, 40, 460, -160], 'ff813a', 'ffb177', 'fff0bd'],
    [[-48, 34, 516, -42], 'ff5022', 'ff8d46', 'ffde95'],
    [[42, 58, 553, 18], 'e6340b', 'ff5927', 'ffa84b'],
    [[140, 16, 648, 67], 'ffa359', 'ff3913', 'ff6026'],
    [[280, 48, 730, 150], 'ffe298', 'ff8234', 'ff4524'],
  ],
  [
    ['82d5c0', 'b7f4d5', 'daf7c0'],
    [[180, -40, -180, 220], 'd6ffda', '85eabf', '0c997e'],
    [[390, 200, -280, 130], '90e7be', '30b998', '007865'],
    [[430, 245, -220, 245], '41b798', '007760', '004c46'],
    [[480, 355, -224, 385], '188771', '005749', '002e30'],
    [[604, 310, 34, 478], '85ddb0', '17a285', '006c66'],
  ],
  [
    ['ffe2ff', 'eac5ff', 'cba7ff'],
    [[-120, 460, 74, -200], 'fff3ff', 'eabfff', 'b080fb'],
    [[32, 424, 74, -174], 'ecceff', 'c28aff', '9c58ec'],
    [[165, 509, 62, -168], 'c398fe', '8e52ee', '7731cf'],
    [[253, 664, 49, -80], 'd9aeff', 'ad69fb', '923be9'],
    [[400, 744, 114, 41], 'f5ddff', 'cc96fc', 'ac5af2'],
  ],
  [
    ['5fbdfe', 'a1e4ff', 'defaff'],
    [[323, -96, -137, 168], 'f5fdff', 'a0e6ff', '3da3f3'],
    [[408, -97, -38, 315], 'acf4ff', '59cafb', '0d7be2'],
    [[452, -49, 118, 449], '72dffe', '20acef', '145ecc'],
    [[526, 4, 326, 444], '77dbff', '238dea', '054ab5'],
    [[550, 145, 343, 540], 'c0f8ff', '66ccff', '0982db'],
  ],
  [
    ['ff90a2', 'ffcebf', 'ffe1cd'],
    [[-135, 250, 60, -115], 'ffe9ce', 'ffb3ad', 'fb6a86'],
    [[-75, 260, 224, -80], 'ffbaae', 'fc6480', 'ea175c'],
    [[31, 296, 295, -40], 'ff9398', 'f63568', 'bd0e4c'],
    [[93, 314, 420, -14], 'ff676f', 'cf114c', '9e0b51'],
    [[145, 386, 606, 8], 'ffb89d', 'ff5374', 'f01860'],
  ],
]
const int = (n) => {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
function chunk(name, data) {
  const buf = Buffer.concat([Buffer.from(name), data])
  return Buffer.concat([int(data.length), buf, int(crc32(buf))])
}
const width = 1200,
  height = 360
const rgb = (hex) => hex.match(/../g).map((n) => parseInt(n, 16))
let seed = 25
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
scenes.forEach((scene, i) => {
  const pixels = Buffer.alloc(height * (1 + width * 3))
  for (let x = 0; x < width; x++) {
    const t = x / width,
      u = 1 - t
    const layers = scene.map((row, k) => {
      const [a, b, c, d] = k ? row[0] : [-120, -120, -120, -120]
      return {
        y: a * u ** 3 + 3 * b * u * u * t + 3 * c * u * t * t + d * t ** 3,
        colors: row.slice(-3).map(rgb),
      }
    })
    for (let y = 0; y < height; y++) {
      const pos = (y / height) * 270
      let n = layers.findLastIndex((l) => l.y <= pos)
      const layer = layers[n],
        next = layers[n + 1]
      const depth = (pos - layer.y) / Math.max(75, (next?.y ?? layer.y + 215) - layer.y)
      const s = Math.min(1, Math.pow(depth, 0.84)) * 0.63 + 0.37 * (i % 2 ? t : u)
      const f = s < 0.5 ? s * 2 : s * 2 - 1
      const noise = (random() + random() - 1) * 11
      for (let j = 0; j < 3; j++) {
        const [a, b, c] = layer.colors.map((col) => col[j])
        const v = (s < 0.5 ? a * (1 - f) + b * f : b * (1 - f) + c * f) + noise
        pixels[y * (width * 3 + 1) + 1 + x * 3 + j] = Math.max(0, Math.min(255, v))
      }
    }
  }
  writeFileSync(
    'public/cover-' + i + '.png',
    Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'),
      chunk('IHDR', Buffer.concat([int(width), int(height), Buffer.from([8, 2, 0, 0, 0])])),
      chunk('IDAT', deflateSync(pixels)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  )
})
