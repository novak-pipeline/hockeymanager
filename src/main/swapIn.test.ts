import { describe, expect, it, vi } from 'vitest'
import { swapIn } from './swapIn'

const refused = (code: string): Error => Object.assign(new Error(code), { code })

describe('swapIn', () => {
  it('tries again while something else holds the file, then lands', async () => {
    const rename = vi.fn<(a: string, b: string) => Promise<void>>()
      .mockRejectedValueOnce(refused('EPERM')).mockRejectedValueOnce(refused('EBUSY')).mockResolvedValue(undefined)
    await swapIn('a.tmp', 'a', rename)
    expect(rename).toHaveBeenCalledTimes(3)
  })

  it('throws any other error at once', async () => {
    const rename = vi.fn<(a: string, b: string) => Promise<void>>().mockRejectedValue(refused('ENOSPC'))
    await expect(swapIn('a.tmp', 'a', rename)).rejects.toThrow('ENOSPC')
    expect(rename).toHaveBeenCalledTimes(1)
  })

  it('gives up with the error when the file never comes free', async () => {
    const rename = vi.fn<(a: string, b: string) => Promise<void>>().mockRejectedValue(refused('EPERM'))
    await expect(swapIn('a.tmp', 'a', rename)).rejects.toThrow('EPERM')
    expect(rename).toHaveBeenCalledTimes(10)
  }, 10_000)
})
