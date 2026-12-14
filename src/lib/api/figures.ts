import { apiFetch } from './client'

export interface FigureDto {
  id: string
  noteId: string | null
  sdkVersion: string
  mode: string
  script: string
  height: number
  axes: boolean
  grid: boolean
  lockViewport: boolean
  layout: string
  title: string | null
  caption: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateFigureRequest {
  noteId?: string
  sdkVersion?: string
  mode?: string
  script?: string
  height?: number
  axes?: boolean
  grid?: boolean
  lockViewport?: boolean
  layout?: 'full' | 'half'
  title?: string | null
  caption?: string | null
}

export interface UpdateFigureRequest {
  sdkVersion?: string
  mode?: string
  script?: string
  height?: number
  axes?: boolean
  grid?: boolean
  lockViewport?: boolean
  layout?: 'full' | 'half'
  title?: string | null
  caption?: string | null
}

export interface DrawFigureRequest {
  prompt: string
  mode?: string
  before?: string
  after?: string
}

const id = (value: string) => encodeURIComponent(value)

export const figuresApi = {
  async create(body: CreateFigureRequest, signal?: AbortSignal): Promise<FigureDto> {
    const response = await apiFetch<FigureDto>('/v1/figures', {
      method: 'POST',
      body,
      signal,
    })
    return response.data
  },

  async get(figureId: string, signal?: AbortSignal): Promise<FigureDto> {
    const response = await apiFetch<FigureDto>(`/v1/figures/${id(figureId)}`, {
      signal,
    })
    return response.data
  },

  async update(figureId: string, body: UpdateFigureRequest, signal?: AbortSignal): Promise<FigureDto> {
    const response = await apiFetch<FigureDto>(`/v1/figures/${id(figureId)}`, {
      method: 'PATCH',
      body,
      signal,
    })
    return response.data
  },

  async draw(figureId: string, body: DrawFigureRequest, signal?: AbortSignal): Promise<FigureDto> {
    const response = await apiFetch<FigureDto>(`/v1/figures/${id(figureId)}/draw`, {
      method: 'POST',
      body,
      signal,
    })
    return response.data
  },

  async remove(figureId: string, signal?: AbortSignal): Promise<void> {
    await apiFetch<void>(`/v1/figures/${id(figureId)}`, {
      method: 'DELETE',
      signal,
    })
  },
}
