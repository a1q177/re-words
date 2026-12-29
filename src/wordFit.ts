type WordLayout = { width:number; limit:number; font:number; min:number; phrase:boolean }

// Mobile font substitution and minimum font settings can make a proportional
// estimate miss. Only pay for another layout if the rendered word still spills.
export function fitWordWidth({width,limit,font,min,phrase}:WordLayout, resize:(size:number, wrap:boolean)=>number) {
  if (limit < 1 || width <= limit) return
  const floor = Math.min(font, 13)
  const scale = (size:number) => Math.floor((limit - 1) * size / width * 10) / 10
  const single = scale(font)
  const wrap = phrase && single < Math.min(min + 1, font)
  let size = wrap ? Math.min(font, Math.max(min + 1, Math.min(28, single * 1.95))) : Math.max(floor, single)
  for (let pass = 0; pass < 3; pass++) {
    width = resize(size, wrap)
    if (width <= limit || size <= floor) break
    size = Math.max(floor, scale(size))
  }
}
