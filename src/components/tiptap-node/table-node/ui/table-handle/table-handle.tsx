"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { Editor } from "@tiptap/react"
import type { ComponentType } from "react"
import { FloatingPortal } from "@floating-ui/react"
import type { Node } from "@tiptap/pm/model"

import {
  colDragStart,
  rowDragStart,
} from "@/components/tiptap-node/table-node/extensions/table-handle"

// --- Hooks ---
import { useTiptapEditor } from "@/hooks/use-tiptap-editor"
import { useTableHandlePositioning } from "@/components/tiptap-node/table-node/ui/table-handle/use-table-handle-positioning"
import { useTableHandleState } from "@/components/tiptap-node/table-node/hooks/use-table-handle-state"
import { type Orientation } from "@/components/tiptap-node/table-node/lib/tiptap-table-utils"

// --- Components ---
import { TableHandleMenu } from "@/components/tiptap-node/table-node/ui/table-handle-menu"

export interface TableHandleButtonProps {
  editor: Editor
  orientation: Orientation
  index?: number
  tablePos?: number
  tableNode?: Node
  onToggleOtherHandle?: (visible: boolean) => void
  onOpenChange?: (open: boolean) => void
  dragStart?: (e: React.DragEvent) => void
}

export interface TableHandleRenderProps {
  editor: Editor
  state: ReturnType<typeof useTableHandleState>
  rowHandle: ReturnType<typeof useTableHandlePositioning>["rowHandle"]
  colHandle: ReturnType<typeof useTableHandlePositioning>["colHandle"]
  toggleRowVisibility: (visible: boolean) => void
  toggleColumnVisibility: (visible: boolean) => void
}

export interface TableHandleProps {
  /**
   * The Tiptap editor instance.
   */
  editor?: Editor | null

  /**
   * Custom component to render for row handles.
   * If not provided, uses the default TableHandleMenu.
   */
  rowButton?: ComponentType<TableHandleButtonProps>

  /**
   * Custom component to render for column handles.
   * If not provided, uses the default TableHandleMenu.
   */
  columnButton?: ComponentType<TableHandleButtonProps>

  /**
   * Render in the viewport instead of the table's local control container.
   * Use this only when an ancestor applies CSS zoom to the editor.
   */
  portalToBody?: boolean
}

/**
 * Main table handle component that manages the positioning and rendering
 * of table row/column handles, extend buttons, and context menus.
 *
 * This component can be extended with custom row and column buttons,
 * or completely customized using the render prop pattern.
 */
export function TableHandle({
  editor: providedEditor,
  rowButton: CustomRowButton,
  columnButton: CustomColumnButton,
  portalToBody = false,
}: TableHandleProps) {
  const { editor } = useTiptapEditor(providedEditor)
  const state = useTableHandleState({ editor })

  const [isRowVisible, setIsRowVisible] = useState(true)
  const [isColumnVisible, setIsColumnVisible] = useState(true)
  const [menuOpen, setMenuOpen] = useState<null | "row" | "column">(null)

  // Preserve the last valid table/cell geometry & portal container while a handle menu
  // is open so ProseMirror selection updates or pointer leave never detach the anchor
  // and snap the floating menu to (0, 0) at the top-left of the viewport.
  const lastValidRef = useRef<{
    referencePosCell: DOMRect | null
    referencePosTable: DOMRect | null
    widgetContainer: HTMLElement | null
    rowIndex: number | undefined
    colIndex: number | undefined
    blockPos: number | undefined
    block: Node | undefined
  }>({
    referencePosCell: null,
    referencePosTable: null,
    widgetContainer: null,
    rowIndex: undefined,
    colIndex: undefined,
    blockPos: undefined,
    block: undefined,
  })

  useEffect(() => {
    if (state?.referencePosCell && state?.referencePosTable) {
      lastValidRef.current = {
        referencePosCell: state.referencePosCell,
        referencePosTable: state.referencePosTable,
        widgetContainer: state.widgetContainer ?? lastValidRef.current.widgetContainer,
        rowIndex: state.rowIndex ?? lastValidRef.current.rowIndex,
        colIndex: state.colIndex ?? lastValidRef.current.colIndex,
        blockPos: state.blockPos ?? lastValidRef.current.blockPos,
        block: state.block ?? lastValidRef.current.block,
      }
    }
  }, [state])

  // eslint-disable-next-line react-hooks/preserve-manual-memoization -- hand-tuned memo for drag state; keep as-is
  const draggingState = useMemo(() => {
    if (!state?.draggingState) return undefined

    return {
      draggedCellOrientation: state.draggingState.draggedCellOrientation,
      mousePos: state.draggingState.mousePos,
      initialOffset: state.draggingState.initialOffset,
    }
  }, [state?.draggingState])

  const effectiveShow = Boolean(state?.show || menuOpen !== null)
  // eslint-disable-next-line react-hooks/refs -- fallback geometry while handle menu is open
  const effectiveCellRect = state?.referencePosCell ?? (menuOpen ? lastValidRef.current.referencePosCell : null)
  // eslint-disable-next-line react-hooks/refs -- fallback geometry while handle menu is open
  const effectiveTableRect = state?.referencePosTable ?? (menuOpen ? lastValidRef.current.referencePosTable : null)

  const { rowHandle, colHandle } = useTableHandlePositioning(
    effectiveShow,
    effectiveCellRect,
    effectiveTableRect,
    draggingState
  )

  const toggleRowVisibility = useCallback((visible: boolean) => {
    setIsRowVisible(visible)
  }, [])

  const toggleColumnVisibility = useCallback((visible: boolean) => {
    setIsColumnVisible(visible)
  }, [])

  const handleMenuOpenChange = useCallback(
    (type: "row" | "column", open: boolean) => {
      setMenuOpen(open ? type : null)
    },
    []
  )

  if (!editor || !state) return null

  // eslint-disable-next-line react-hooks/refs -- preserve valid portal container & indices while menu is open
  const effectiveWidgetContainer = state.widgetContainer ?? (menuOpen ? lastValidRef.current.widgetContainer : null)
  // eslint-disable-next-line react-hooks/refs -- preserve valid indices while menu is open
  const effectiveRowIndex = state.rowIndex ?? (menuOpen ? lastValidRef.current.rowIndex : undefined)
  // eslint-disable-next-line react-hooks/refs -- preserve valid indices while menu is open
  const effectiveColIndex = state.colIndex ?? (menuOpen ? lastValidRef.current.colIndex : undefined)
  // eslint-disable-next-line react-hooks/refs -- preserve valid blockPos while menu is open
  const effectiveBlockPos = state.blockPos ?? (menuOpen ? lastValidRef.current.blockPos : undefined)
  // eslint-disable-next-line react-hooks/refs -- preserve valid block while menu is open
  const effectiveBlock = state.block ?? (menuOpen ? lastValidRef.current.block : undefined)

  // Never fall back to document.body (0, 0) if the table widget container is missing/detached.
  if (!portalToBody && (!effectiveWidgetContainer || !effectiveWidgetContainer.isConnected)) {
    return null
  }

  const hasValidRowIndex = typeof effectiveRowIndex === "number"
  const hasValidColIndex = typeof effectiveColIndex === "number"

  const shouldShowRow =
    (isRowVisible && rowHandle.isMounted && hasValidRowIndex) ||
    menuOpen === "row"

  const shouldShowColumn =
    (isColumnVisible && colHandle.isMounted && hasValidColIndex) ||
    menuOpen === "column"

  const RowButton = CustomRowButton || TableHandleMenu
  const ColumnButton = CustomColumnButton || TableHandleMenu

  return (
    <FloatingPortal root={portalToBody ? undefined : effectiveWidgetContainer}>
      {shouldShowRow && (
        <div
          className={
            portalToBody
              ? "tiptap-table-handle-floating tiptap-table-handle-viewport-floating"
              : "tiptap-table-handle-floating"
          }
          // eslint-disable-next-line react-hooks/refs -- floating-ui handle props, read during render by design
          ref={rowHandle.ref}
          // eslint-disable-next-line react-hooks/refs -- floating-ui handle props, read during render by design
          style={rowHandle.style}
        >
          <RowButton
            editor={editor}
            orientation="row"
            index={effectiveRowIndex}
            tablePos={effectiveBlockPos}
            tableNode={effectiveBlock}
            onToggleOtherHandle={toggleColumnVisibility}
            dragStart={rowDragStart}
            onOpenChange={(open) => handleMenuOpenChange("row", open)}
          />
        </div>
      )}

      {shouldShowColumn && (
        <div
          className={
            portalToBody
              ? "tiptap-table-handle-floating tiptap-table-handle-viewport-floating"
              : "tiptap-table-handle-floating"
          }
          // eslint-disable-next-line react-hooks/refs -- floating-ui handle props, read during render by design
          ref={colHandle.ref}
          // eslint-disable-next-line react-hooks/refs -- floating-ui handle props, read during render by design
          style={colHandle.style}
        >
          <ColumnButton
            editor={editor}
            orientation="column"
            index={effectiveColIndex}
            tablePos={effectiveBlockPos}
            tableNode={effectiveBlock}
            onToggleOtherHandle={toggleRowVisibility}
            dragStart={colDragStart}
            onOpenChange={(open) => handleMenuOpenChange("column", open)}
          />
        </div>
      )}
    </FloatingPortal>
  )
}

TableHandle.displayName = "TableHandle"
