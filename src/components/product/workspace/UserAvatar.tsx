'use client'

import { useMemo } from 'react'
import { Avatar, Style } from '@dicebear/core'
import lineFaceDefinition from '@dicebear/styles/line-face.json'

const lineFaceStyle = new Style(lineFaceDefinition)

/**
 * Incantly brand-harmonized soft blue / indigo / ice backgrounds + deep navy ink
 * so the crisp line-art faces stay legible and cohesive on both light and dark canvases.
 */
const INCANTLY_AVATAR_BACKGROUNDS = [
  '#dbeafe',
  '#e0e7ff',
  '#e0f2fe',
  '#ede9fe',
  '#cffafe',
  '#bfdbfe',
]

const INCANTLY_AVATAR_INK = ['#1e3a8a', '#172554', '#0f172a']

const uriCache = new Map<string, string>()

/** Returns a cached, deterministic DiceBear `line-face` SVG data URI for any user seed. */
export function getUserAvatarDataUri(seed: string): string {
  const key = (seed || 'incantly-user').trim().toLowerCase()
  const cached = uriCache.get(key)
  if (cached) return cached
  const avatar = new Avatar(lineFaceStyle, {
    seed: key,
    backgroundColor: INCANTLY_AVATAR_BACKGROUNDS,
    inkColor: INCANTLY_AVATAR_INK,
  })
  const uri = avatar.toDataUri()
  if (uriCache.size > 500) uriCache.clear()
  uriCache.set(key, uri)
  return uri
}

export interface UserAvatarProps {
  /** Stable identifier (`userId`, `email`, or `name`) used to seed the deterministic avatar. */
  seed: string
  /** Display name for `alt` / `title` tooltips. */
  name?: string
  /** Optional real profile image URL (e.g. Google OAuth avatar); falls back to DiceBear `line-face`. */
  imageUrl?: string | null
  /** Optional accent ring color (e.g. live collaborator cursor color). */
  ringColor?: string
  /** Tailwind size class (default `size-7`). */
  sizeClassName?: string
  className?: string
  title?: string
}

/**
 * Seamless user avatar used everywhere across Incantly (TopBar live presence,
 * Share dialog, comments, @mentions, and sidebar profile).
 */
export function UserAvatar({
  seed,
  name,
  imageUrl,
  ringColor,
  sizeClassName = 'size-7',
  className = '',
  title,
}: UserAvatarProps) {
  const src = useMemo(
    () => (imageUrl && imageUrl.trim().length > 0 ? imageUrl : getUserAvatarDataUri(seed || name || 'user')),
    [imageUrl, seed, name],
  )

  return (
    <span
      title={title ?? name}
      style={ringColor ? { borderColor: ringColor } : undefined}
      className={`relative inline-flex shrink-0 overflow-hidden rounded-full border border-default/60 bg-[#dbeafe] ${sizeClassName} ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- inline DiceBear data URI / user avatar */}
      <img
        src={src}
        alt={name ? `${name} avatar` : 'User avatar'}
        className="size-full object-cover select-none"
        draggable={false}
      />
    </span>
  )
}
