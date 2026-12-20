/**
 * Local M3U playlists: the renderer may only save a file the user chose in the
 * native dialog (« Parcourir… »), or the one already configured for that
 * connection. An arbitrary absolute / UNC path would let it make the main
 * process read any file or reach a network share.
 */
import { isAbsolute } from 'path'
import { assert } from './validate'

const pickedM3uFiles = new Set<string>()

/** Called by M3U_PICK_FILE with the path returned by the native dialog. */
export function rememberPickedM3uFile(path: string): void {
  pickedM3uFiles.add(path)
}

/** Throws (VALIDATION) unless `location` was picked, or is the current file. */
export function assertAllowedM3uFile(location: string, currentLocation: string | null): void {
  assert(location.length > 0 && isAbsolute(location), 'location must be an absolute file path')
  // eslint-disable-next-line no-control-regex
  assert(!/\x00/.test(location), 'location contains invalid characters')
  assert(
    pickedM3uFiles.has(location) || location === currentLocation,
    'location must be a file chosen with « Parcourir… »'
  )
}

/** Tests only. */
export function forgetPickedM3uFiles(): void {
  pickedM3uFiles.clear()
}
