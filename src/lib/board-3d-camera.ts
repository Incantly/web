export type Camera3DViewId = 'iso' | 'top' | 'front' | 'side' | 'back'

export const CAMERA_3D_PRESETS: ReadonlyArray<{
  id: Camera3DViewId
  label: string
  azimuth: number
  elevation: number
}> = [
  { id: 'iso', label: 'Iso', azimuth: 45, elevation: 30 },
  { id: 'top', label: 'Top', azimuth: 0, elevation: 89 },
  { id: 'front', label: 'Front', azimuth: 0, elevation: 0 },
  { id: 'side', label: 'Side', azimuth: 90, elevation: 0 },
  { id: 'back', label: 'Back', azimuth: 180, elevation: 15 },
]

export function is3DFigureMode(mode: string | undefined): boolean {
  if (!mode) return false
  return mode === 'graphing3d' || mode === '3d' || mode.toLowerCase().includes('3d')
}

const SPACE_CAMERA_LINE_RE = /^\s*space\s+with\b.*$/i

/**
 * Applies a 3D camera angle preset (`space with azimuth = Xdeg, elevation = Ydeg`)
 * to a Solutus `graphing3d` script, replacing any existing `space with ...` line.
 */
export function apply3DCameraToScript(script: string, view: Camera3DViewId): string {
  const preset = CAMERA_3D_PRESETS.find((p) => p.id === view) ?? CAMERA_3D_PRESETS[0]
  const nextLine = `space with azimuth = ${preset.azimuth}deg, elevation = ${preset.elevation}deg`
  const lines = script.split('\n')
  const existingIdx = lines.findIndex((line) => SPACE_CAMERA_LINE_RE.test(line))
  if (existingIdx >= 0) {
    lines[existingIdx] = nextLine
    return lines.join('\n')
  }
  return `${script.trimEnd()}\n${nextLine}`
}
