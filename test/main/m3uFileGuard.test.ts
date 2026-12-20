import { afterEach, describe, expect, it } from 'vitest'
import {
  assertAllowedM3uFile,
  forgetPickedM3uFiles,
  rememberPickedM3uFile
} from '../../src/main/ipc/m3uFileGuard'

const abs = process.platform === 'win32' ? 'C:\\playlists\\a.m3u' : '/playlists/a.m3u'
const other = process.platform === 'win32' ? 'C:\\Windows\\win.ini' : '/etc/passwd'

describe('assertAllowedM3uFile', () => {
  afterEach(() => forgetPickedM3uFiles())

  it('refuses a path that was not picked in the dialog', () => {
    expect(() => assertAllowedM3uFile(other, null)).toThrow(/Parcourir/)
    expect(() => assertAllowedM3uFile('\\\\nas\\share\\x.m3u', null)).toThrow()
  })

  it('accepts a picked file, and the file already configured', () => {
    rememberPickedM3uFile(abs)
    expect(() => assertAllowedM3uFile(abs, null)).not.toThrow()
    forgetPickedM3uFiles()
    expect(() => assertAllowedM3uFile(abs, abs)).not.toThrow()
  })

  it('refuses relative paths and NUL bytes', () => {
    rememberPickedM3uFile('a.m3u')
    expect(() => assertAllowedM3uFile('a.m3u', null)).toThrow(/absolute/)
    expect(() => assertAllowedM3uFile(abs + '\0', abs + '\0')).toThrow(/invalid/)
  })
})
