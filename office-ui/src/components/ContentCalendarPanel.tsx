import React, { useCallback, useEffect, useRef, useState } from 'react'
import styled from 'styled-components'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import TextField from '@mui/material/TextField'
import IconButton from '@mui/material/IconButton'
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import RefreshIcon from '@mui/icons-material/Refresh'
import CloseIcon from '@mui/icons-material/Close'
import TodayIcon from '@mui/icons-material/Today'

import { studioSfx } from '../services/StudioSfx'
import { extractApiError } from '../util'

const CalendarBodyGrid = styled.div`
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 14px;

  @media (max-width: 960px) {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }
`

const WeekGridWrap = styled.div`
  background: var(--studio-bg);
  border-radius: 12px;
  padding: 12px;
  border: 1px solid var(--studio-border);
  overflow: auto;
  min-width: 0;
`

const WeekGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(7, minmax(100px, 1fr));
  gap: 8px;
  align-content: start;
`

interface CalendarSlotItem {
  item_type: 'output' | 'idea'
  item_id: string
  title: string
  date: string
  time: string
  series_day?: number | null
  status: string
  notes?: string
  estimated_cost?: string
  category?: string
  source?: string
}

interface CalendarDay {
  date: string
  weekday: string
  day_num: number
  month_short: string
  is_today: boolean
  items: CalendarSlotItem[]
}

interface BacklogItem {
  item_type: 'output' | 'idea'
  item_id: string
  title: string
  status: string
  estimated_cost?: string
  duration_sec?: number | null
  category?: string
}

interface CalendarViewData {
  start_date: string
  today: string
  days_count: number
  default_publish_time: string
  series: {
    series_id?: string
    title_template?: string
    goal?: string
    current_day?: number
  }
  days: CalendarDay[]
  unscheduled_outputs: BacklogItem[]
  unscheduled_ideas: BacklogItem[]
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return dt.toISOString().slice(0, 10)
}

export default function ContentCalendarPanel({
  onNotice,
}: {
  onNotice: (msg: string) => void
}) {
  const [calendar, setCalendar] = useState<CalendarViewData | null>(null)
  const [startDate, setStartDate] = useState<string>('')
  const startDateRef = useRef<string>('')
  const [selectedItem, setSelectedItem] = useState<BacklogItem | null>(null)
  const [slotTime, setSlotTime] = useState('18:30')
  const [seriesDayInput, setSeriesDayInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [dragOverDate, setDragOverDate] = useState<string | null>(null)

  const loadCalendar = useCallback(async (overrideStart?: string) => {
    try {
      const targetStart = overrideStart !== undefined ? overrideStart : startDateRef.current
      const qs = new URLSearchParams({ days: '14' })
      if (targetStart) qs.set('start_date', targetStart)
      const res = await fetch(`/api/calendar?${qs.toString()}`)
      if (!res.ok) return
      const data: CalendarViewData = await res.json()
      setCalendar(data)
      if (!startDateRef.current) {
        startDateRef.current = data.start_date
        setStartDate(data.start_date)
      }
      if (data.default_publish_time) {
        setSlotTime((prev) => prev || data.default_publish_time)
      }
      setSelectedItem((prev) => {
        if (
          prev &&
          (data.unscheduled_outputs.some((o) => o.item_id === prev.item_id && o.item_type === prev.item_type) ||
            data.unscheduled_ideas.some((i) => i.item_id === prev.item_id && i.item_type === prev.item_type))
        ) {
          return prev
        }
        return data.unscheduled_outputs[0] || data.unscheduled_ideas[0] || null
      })
    } catch {
      // ignore offline preview
    }
  }, [])

  useEffect(() => {
    loadCalendar()
  }, [loadCalendar])

  const assignToDate = async (item: BacklogItem, targetDate: string) => {
    if (busy) return
    const trimmedDay = seriesDayInput.trim()
    let parsedDay: number | undefined
    if (trimmedDay) {
      const n = Number(trimmedDay)
      if (!Number.isInteger(n) || n < 1 || n > 999) {
        onNotice('Error: Day # must be a whole number between 1 and 999.')
        setDragOverDate(null)
        return
      }
      parsedDay = n
    }
    setBusy(true)
    studioSfx.play('tap')
    try {
      const res = await fetch('/api/calendar/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          item_type: item.item_type,
          item_id: item.item_id,
          date: targetDate,
          time: slotTime || calendar?.default_publish_time || '18:30',
          series_day: parsedDay,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Could not schedule item'))
      studioSfx.play('saved')
      onNotice(
        `Scheduled ${item.item_type === 'output' ? 'Reel' : 'Idea'} "${item.title}" for ${targetDate} at ${data.slot.time}.`
      )
      setSelectedItem(null)
      setSeriesDayInput('')
      await loadCalendar()
    } catch (err: any) {
      onNotice(`Error: ${err.message}`)
    } finally {
      setBusy(false)
      setDragOverDate(null)
    }
  }

  const handleRemoveSlot = async (itemType: string, itemId: string) => {
    if (busy) return
    setBusy(true)
    studioSfx.play('tap')
    try {
      const res = await fetch(
        `/api/calendar/schedule/${encodeURIComponent(itemType)}/${encodeURIComponent(itemId)}`,
        { method: 'DELETE' }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Could not unschedule item'))
      onNotice(`Removed ${itemId} from calendar.`)
      await loadCalendar()
    } catch (err: any) {
      onNotice(`Error: ${err.message}`)
    } finally {
      setBusy(false)
    }
  }

  const shiftWindow = async (deltaDays: number) => {
    const base = startDateRef.current || startDate || calendar?.start_date || calendar?.today
    if (!base) return
    const next = addDaysIso(base, deltaDays)
    startDateRef.current = next
    setStartDate(next)
    await loadCalendar(next)
  }

  const jumpToday = async () => {
    const today = calendar?.today || ''
    startDateRef.current = today
    setStartDate(today)
    await loadCalendar(today)
  }

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Top Series & Slot Controls */}
      <div
        style={{
          background: 'var(--studio-bg)',
          borderRadius: 12,
          padding: '10px 14px',
          border: '1px solid var(--studio-border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <CalendarMonthIcon style={{ color: 'var(--studio-accent)', fontSize: 20 }} />
          <strong style={{ fontSize: 14 }}>14-Day Content Calendar</strong>
          <Chip
            size="small"
            color="primary"
            label={`Active Series: Day ${calendar?.series?.current_day ?? 1}`}
          />
          {calendar?.series?.goal && (
            <span style={{ fontSize: 12, color: 'var(--studio-ink-muted)' }}>
              {calendar.series.goal}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <TextField
            size="small"
            label="Post Time"
            type="time"
            value={slotTime}
            onChange={(e) => setSlotTime(e.target.value)}
            style={{ width: 152 }}
          />
          <TextField
            size="small"
            label="Day #"
            type="number"
            placeholder="auto"
            inputProps={{ min: 1, max: 999 }}
            value={seriesDayInput}
            onChange={(e) => setSeriesDayInput(e.target.value)}
            style={{ width: 82 }}
          />
          <Button size="small" startIcon={<ChevronLeftIcon />} onClick={() => shiftWindow(-7)}>
            Prev
          </Button>
          <Button size="small" startIcon={<TodayIcon />} onClick={jumpToday}>
            Today
          </Button>
          <Button size="small" endIcon={<ChevronRightIcon />} onClick={() => shiftWindow(7)}>
            Next
          </Button>
          <Button size="small" startIcon={<RefreshIcon />} onClick={() => loadCalendar()}>
            Refresh
          </Button>
        </div>
      </div>

      <CalendarBodyGrid>
        {/* Left: Backlog of Unscheduled Reels & Cooking Ideas */}
        <div
          style={{
            background: 'var(--studio-bg)',
            borderRadius: 12,
            padding: 12,
            border: '1px solid var(--studio-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            overflowY: 'auto',
          }}
        >
          <div style={{ fontSize: 12, color: 'var(--studio-ink-muted)', lineHeight: 1.4 }}>
            {selectedItem ? (
              <span style={{ color: 'var(--studio-accent-bright)', fontWeight: 700 }}>
                Selected: &ldquo;{selectedItem.title}&rdquo; — click or drag onto any day cell to schedule.
              </span>
            ) : (
              'Select or drag a Reel or idea onto any day slot to schedule it.'
            )}
          </div>

          <strong style={{ fontSize: 12.5 }}>
            Unscheduled Reels ({calendar?.unscheduled_outputs.length || 0})
          </strong>
          {calendar?.unscheduled_outputs.length ? (
            calendar.unscheduled_outputs.map((item) => {
              const active =
                selectedItem?.item_type === item.item_type && selectedItem?.item_id === item.item_id
              return (
                <div
                  key={`out-${item.item_id}`}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/json', JSON.stringify(item))
                    setSelectedItem(item)
                  }}
                  onClick={() => {
                    studioSfx.play('tap')
                    setSelectedItem(active ? null : item)
                  }}
                  style={{
                    padding: '9px 10px',
                    borderRadius: 9,
                    cursor: 'grab',
                    background: active ? 'var(--studio-accent-soft)' : 'var(--studio-surface-raised)',
                    border: active
                      ? '1px solid var(--studio-border-strong)'
                      : '1px solid var(--studio-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <Chip size="small" label="Reel" color="secondary" />
                    <span style={{ fontSize: 11, color: 'var(--studio-ink-muted)' }}>{item.status}</span>
                  </div>
                  <strong style={{ fontSize: 12.5 }}>{item.title}</strong>
                  <span style={{ fontSize: 11, color: 'var(--studio-ink-muted)' }}>
                    {item.item_id}
                    {item.estimated_cost ? ` · ${item.estimated_cost}` : ''}
                  </span>
                </div>
              )
            })
          ) : (
            <div style={{ fontSize: 12, color: 'var(--studio-ink-muted)' }}>
              All ready Reels are scheduled or published.
            </div>
          )}

          <strong style={{ fontSize: 12.5, marginTop: 4 }}>
            Queued Cooking Ideas ({calendar?.unscheduled_ideas.length || 0})
          </strong>
          {calendar?.unscheduled_ideas.length ? (
            calendar.unscheduled_ideas.map((item) => {
              const active =
                selectedItem?.item_type === item.item_type && selectedItem?.item_id === item.item_id
              return (
                <div
                  key={`idea-${item.item_id}`}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/json', JSON.stringify(item))
                    setSelectedItem(item)
                  }}
                  onClick={() => {
                    studioSfx.play('tap')
                    setSelectedItem(active ? null : item)
                  }}
                  style={{
                    padding: '9px 10px',
                    borderRadius: 9,
                    cursor: 'grab',
                    background: active ? 'var(--studio-accent-soft)' : 'var(--studio-surface-raised)',
                    border: active
                      ? '1px solid var(--studio-border-strong)'
                      : '1px solid var(--studio-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <Chip size="small" label={item.category || 'idea'} />
                    <span style={{ fontSize: 11, color: 'var(--studio-ink-muted)' }}>{item.item_id}</span>
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>{item.title}</div>
                </div>
              )
            })
          ) : (
            <div style={{ fontSize: 12, color: 'var(--studio-ink-muted)' }}>No unscheduled ideas left.</div>
          )}
        </div>

        {/* Right: 7-Column x 2-Week Posting Grid */}
        <WeekGridWrap>
          <WeekGrid>
          {(calendar?.days || []).map((day) => {
            const isDragOver = dragOverDate === day.date
            return (
              <div
                key={day.date}
                data-calendar-date={day.date}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragOverDate(day.date)
                }}
                onDragLeave={() => setDragOverDate((cur) => (cur === day.date ? null : cur))}
                onDrop={(e) => {
                  e.preventDefault()
                  const raw = e.dataTransfer.getData('application/json')
                  if (raw) {
                    try {
                      const dropped: BacklogItem = JSON.parse(raw)
                      assignToDate(dropped, day.date)
                      return
                    } catch {
                      // fallback to selectedItem
                    }
                  }
                  if (selectedItem) assignToDate(selectedItem, day.date)
                }}
                onClick={() => {
                  if (selectedItem && !busy) {
                    assignToDate(selectedItem, day.date)
                  }
                }}
                style={{
                  minHeight: 148,
                  borderRadius: 10,
                  padding: 8,
                  background: isDragOver
                    ? 'var(--studio-accent-soft)'
                    : 'var(--studio-surface-raised)',
                  border: day.is_today
                    ? '2px solid var(--studio-accent)'
                    : isDragOver
                    ? '1px dashed var(--studio-accent-bright)'
                    : '1px solid var(--studio-border)',
                  cursor: selectedItem ? 'pointer' : 'default',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      color: day.is_today ? 'var(--studio-accent-bright)' : 'var(--studio-ink-muted)',
                    }}
                  >
                    {day.weekday} {day.day_num}
                  </span>
                  {selectedItem && (
                    <span style={{ fontSize: 10, whiteSpace: 'nowrap', color: 'var(--studio-accent)' }}>+ Place</span>
                  )}
                </div>

                {day.items.map((slot) => (
                  <div
                    key={`${slot.item_type}-${slot.item_id}`}
                    draggable={slot.source !== 'published' && slot.status !== 'published'}
                    onClick={(e) => e.stopPropagation()}
                    onDragStart={(e) => {
                      e.stopPropagation()
                      const moveItem: BacklogItem = {
                        item_type: slot.item_type,
                        item_id: slot.item_id,
                        title: slot.title,
                        status: slot.status,
                        estimated_cost: slot.estimated_cost,
                        category: slot.category,
                      }
                      e.dataTransfer.setData('application/json', JSON.stringify(moveItem))
                      setSelectedItem(moveItem)
                    }}
                    style={{
                      padding: '6px 7px',
                      borderRadius: 8,
                      background:
                        slot.status === 'published'
                          ? 'rgba(111, 184, 138, 0.14)'
                          : 'var(--studio-bg)',
                      border: '1px solid var(--studio-border-strong)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--studio-accent-bright)' }}>
                        {slot.time}
                        {slot.series_day ? ` · Day ${slot.series_day}` : ''}
                      </span>
                      {slot.source !== 'published' && slot.status !== 'published' && (
                        <IconButton
                          size="small"
                          aria-label={`Remove ${slot.item_id} from ${day.date}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            handleRemoveSlot(slot.item_type, slot.item_id)
                          }}
                          style={{ padding: 2 }}
                        >
                          <CloseIcon style={{ fontSize: 13 }} />
                        </IconButton>
                      )}
                    </div>
                    <div style={{ fontSize: 11.5, fontWeight: 600, lineHeight: 1.3 }}>{slot.title}</div>
                    <div style={{ fontSize: 10, color: 'var(--studio-ink-muted)' }}>
                      {slot.item_type === 'output' ? 'Reel' : 'Idea'} · {slot.status}
                    </div>
                  </div>
                ))}
              </div>
            )
          })}
          </WeekGrid>
        </WeekGridWrap>
      </CalendarBodyGrid>
    </div>
  )
}
