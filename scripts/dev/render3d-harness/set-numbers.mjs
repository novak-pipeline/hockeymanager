// Before and after from one tree: --set='{"gear":[0,0,0,0.6,1]}' changes numbers of CORE (motion/core.ts), --habits='{..}' those of HABITS (skaterHabits.ts).
export async function setNumbers(page) {
  for (const [k, file, name] of [['set', 'motion/core.ts', 'CORE'], ['habits', 'skaterHabits.ts', 'HABITS']]) {
    const x = process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
    if (!x) continue
    await page.evaluate(async ([x, file, name]) => {
      const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes(file))
      if (!u) throw new Error(`${file} is not in the page's list of files`)
      Object.assign((await import(u))[name], x)
    }, [JSON.parse(x), file, name])
  }
}
