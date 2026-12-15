import React, { useEffect } from 'react'
import styled, { keyframes } from 'styled-components'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Chip from '@mui/material/Chip'
import LinearProgress from '@mui/material/LinearProgress'
import Alert from '@mui/material/Alert'
import CloseIcon from '@mui/icons-material/Close'
import NearMeIcon from '@mui/icons-material/NearMe'
import InsertDriveFileIcon from '@mui/icons-material/InsertDriveFile'
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import GroupsIcon from '@mui/icons-material/Groups'
import MenuBookIcon from '@mui/icons-material/MenuBook'
import Tooltip from '@mui/material/Tooltip'

import AdamImg from '../images/login/Adam_login.png'
import AshImg from '../images/login/Ash_login.png'
import LucyImg from '../images/login/Lucy_login.png'
import NancyImg from '../images/login/Nancy_login.png'

import phaserGame from '../PhaserGame'
import Game from '../scenes/Game'
import { useAppSelector, useAppDispatch } from '../hooks'
import { closeComputerDialog, setSelectedAgentId } from '../stores/ComputerStore'
import {
  AGENT_BLUEPRINTS,
  AGENT_ORDER,
  AgentStatusType,
} from '../types/StudioTypes'
import { studioSfx } from '../services/StudioSfx'

const backdropFade = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`

const modalEnter = keyframes`
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
`

const AVATAR_IMG: Record<string, string> = {
  adam: AdamImg,
  ash: AshImg,
  lucy: LucyImg,
  nancy: NancyImg,
}

const Backdrop = styled.div`
  pointer-events: auto;
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  padding: 24px 48px;
  z-index: 30;
  background: rgba(12, 9, 7, 0.62);
  backdrop-filter: blur(6px);
  animation: ${backdropFade} var(--dur-modal) var(--ease-enter) both;

  @media (max-width: 680px) {
    padding: 12px;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`

const Wrapper = styled.div`
  width: 100%;
  max-width: 1020px;
  height: 100%;
  margin: 0 auto;
  background: var(--studio-surface);
  border-radius: 18px;
  padding: 22px 26px;
  color: var(--studio-ink);
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 16px;
  box-shadow: var(--studio-shadow);
  border: 1px solid var(--studio-border);
  transform-origin: center;
  animation: ${modalEnter} var(--dur-modal) var(--ease-enter) both;

  .close {
    position: absolute;
    top: 12px;
    right: 12px;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`

const AgentTabs = styled.div`
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  padding-right: 36px;
`

const BodyGrid = styled.div`
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 260px 1fr;
  gap: 18px;

  @media (max-width: 760px) {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }
`

const ProfileCard = styled.div`
  background: var(--studio-bg);
  border-radius: 14px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
  border: 1px solid var(--studio-border);
  overflow-y: auto;

  .sprite-box {
    width: 112px;
    height: 140px;
    flex-shrink: 0;
    background: #e6dfd2;
    border-radius: 11px;
    display: flex;
    align-items: center;
    justify-content: center;

    img {
      width: 76px;
      height: 110px;
      object-fit: contain;
      image-rendering: pixelated;
    }
  }
`

const ConsolePane = styled.div`
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
  padding-right: 4px;
`

const SectionBox = styled.div`
  background: var(--studio-bg);
  border-radius: 13px;
  padding: 15px 17px;
  border: 1px solid var(--studio-border);

  h4 {
    margin: 0 0 8px 0;
    font-family: var(--font-display);
    font-size: 14px;
    font-weight: 700;
    color: var(--studio-ink-muted);
  }
`

export default function ComputerDialog() {
  const dispatch = useAppDispatch()
  const selectedId = useAppSelector((state) => state.computer.selectedAgentId)
  const officeState = useAppSelector((state) => state.studio.officeState)
  const skillsDoc = useAppSelector((state) => state.studio.skillsDoc)
  const activeHuddle = useAppSelector((state) => state.studio.activeHuddle)
  const huddlePending = useAppSelector((state) => state.studio.huddleRequestPending)

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') dispatch(closeComputerDialog())
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch])

  const bp = AGENT_BLUEPRINTS[selectedId] || AGENT_BLUEPRINTS.elena
  const agState = officeState.agents[bp.id]
  const skillProfile = skillsDoc?.agents?.[bp.id]
  const equippedSkills = skillsDoc?.equipped_skills?.[bp.id] || []
  const status = agState?.status || 'IDLE'
  const xpProgress = skillProfile ? skillProfile.xp % 100 : 0

  const startAgentHuddle = () => {
    const game = phaserGame.scene.keys.game as Game
    const teammates = AGENT_ORDER.filter((id) => id !== bp.id).slice(0, 2)
    dispatch(closeComputerDialog())
    game?.network?.triggerHuddle(undefined, [bp.id, ...teammates], 'coffee_atrium')
  }

  const statusColor =
    status === 'WORKING'
      ? 'info'
      : status === 'DONE'
      ? 'success'
      : status === 'ERROR'
      ? 'error'
      : 'default'

  const triggerPreviewStatus = (nextStatus: AgentStatusType) => {
    const game = phaserGame.scene.keys.game as Game
    game?.network?.updateAgentStatus(bp.id, {
      status: nextStatus,
      task_summary:
        nextStatus === 'WORKING'
          ? bp.id === 'devon'
            ? 'Encoding final_reel.mp4 via FFmpeg (Low-Power Mode)'
            : `Executing ${bp.department} pipeline milestone`
          : nextStatus === 'DONE'
          ? `${bp.department} deliverable verified`
          : nextStatus === 'ERROR'
          ? 'Pre-Flight validation gate triggered an alert'
          : `Standing by in ${bp.zone}`,
      progress_pct: nextStatus === 'WORKING' ? 65 : null,
    })
  }

  return (
    <Backdrop onClick={() => dispatch(closeComputerDialog())}>
      <Wrapper onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`${bp.name} workstation`}>
        <IconButton
          aria-label="Close workstation dialog"
          className="close"
          onClick={() => dispatch(closeComputerDialog())}
        >
          <CloseIcon />
        </IconButton>

        {/* Switch between any of the 5 Department Workstations */}
        <AgentTabs>
          {AGENT_ORDER.map((id) => {
            const itemBp = AGENT_BLUEPRINTS[id]
            const st = officeState.agents[id]?.status || 'IDLE'
            return (
              <Button
                key={id}
                size="small"
                variant={id === bp.id ? 'contained' : 'outlined'}
                color={id === bp.id ? 'primary' : 'secondary'}
                onClick={() => dispatch(setSelectedAgentId(id))}
              >
                {itemBp.name} ({st})
              </Button>
            )
          })}
        </AgentTabs>

        <BodyGrid>
          {/* Pixel Avatar Card */}
          <ProfileCard>
            <div className="sprite-box">
              <img src={AVATAR_IMG[bp.texture]} alt={bp.name} />
            </div>
            <div>
              <h3 style={{ margin: '4px 0 2px', fontSize: 21 }}>{bp.name}</h3>
              <div style={{ fontSize: 13, color: 'var(--studio-ink-muted)' }}>{bp.title}</div>
              <div style={{ fontSize: 12, color: 'var(--studio-accent-bright)', marginTop: 3 }}>
                {bp.zone}
              </div>
            </div>
            <Chip label={status} color={statusColor as any} size="small" />

            <Button
              variant="outlined"
              color="secondary"
              size="small"
              startIcon={<NearMeIcon />}
              fullWidth
              onClick={() => {
                studioSfx.play('tap')
                const game = phaserGame.scene.keys.game as Game
                dispatch(closeComputerDialog())
                game?.panToAgent(bp.id)
              }}
            >
              Focus camera on agent
            </Button>

            <Button
              variant="contained"
              color="primary"
              size="small"
              startIcon={<GroupsIcon />}
              fullWidth
              disabled={huddlePending || Boolean(activeHuddle)}
              onClick={() => {
                studioSfx.play('tap')
                startAgentHuddle()
              }}
            >
              {activeHuddle ? 'Huddle in progress' : `Huddle with ${bp.name}`}
            </Button>
          </ProfileCard>

          {/* Live Agent Telemetry & Controls */}
          <ConsolePane>
            <SectionBox>
              <h4>Current task</h4>
              <div style={{ fontSize: 15, fontWeight: 500, marginBottom: 10 }}>
                {agState?.task_summary}
              </div>
              {agState?.progress_pct != null && (
                <div>
                  <LinearProgress
                    variant="determinate"
                    value={Math.min(100, Math.max(0, agState.progress_pct))}
                    color="primary"
                    style={{ height: 8, borderRadius: 4 }}
                  />
                  <div style={{ fontSize: 12, color: 'var(--studio-ink-muted)', marginTop: 5 }}>
                    Progress: {Math.round(agState.progress_pct)}%
                    {agState.current_project ? ` — Project: ${agState.current_project}` : ''}
                  </div>
                </div>
              )}
            </SectionBox>

            {agState?.last_error && (
              <Alert severity="error" variant="outlined">
                <strong>Error log:</strong> {agState.last_error}
              </Alert>
            )}

            {equippedSkills.length > 0 && (
              <SectionBox>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 8,
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <h4 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <MenuBookIcon style={{ fontSize: 15, color: 'var(--studio-sage)' }} />
                    <span>Equipped playbook skills</span>
                  </h4>
                  <span style={{ fontSize: 11.5, color: 'var(--studio-ink-muted)' }}>
                    Injected into {bp.name}&apos;s prompts
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  {equippedSkills.map((sk) => (
                    <Tooltip
                      key={sk.id}
                      title={`${sk.role_usage}${sk.version ? ` (v${sk.version})` : ''}`}
                      arrow
                    >
                      <Chip
                        size="small"
                        label={
                          sk.tier === 'primary'
                            ? `${sk.label} · Primary`
                            : `${sk.label} · Shared`
                        }
                        variant="outlined"
                        style={{
                          borderColor:
                            sk.tier === 'primary'
                              ? 'rgba(88, 184, 130, 0.58)'
                              : 'rgba(235, 202, 152, 0.34)',
                          color: sk.tier === 'primary' ? '#d7f7e4' : 'var(--studio-ink-muted)',
                          background:
                            sk.tier === 'primary'
                              ? 'var(--studio-sage-soft)'
                              : 'rgba(255, 255, 255, 0.03)',
                        }}
                      />
                    </Tooltip>
                  ))}
                </div>
              </SectionBox>
            )}

            <SectionBox>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <h4 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <AutoAwesomeIcon style={{ fontSize: 15, color: 'var(--studio-accent)' }} />
                  <span>Skills and peer learning</span>
                </h4>
                {skillProfile && (
                  <span style={{ fontSize: 12, color: 'var(--studio-accent-bright)', fontWeight: 700 }}>
                    Level {skillProfile.level} — {skillProfile.xp} XP ({skillProfile.discussions_count}{' '}
                    huddles)
                  </span>
                )}
              </div>

              {skillProfile ? (
                <>
                  <LinearProgress
                    variant="determinate"
                    value={xpProgress}
                    color="primary"
                    style={{ height: 6, borderRadius: 4, marginBottom: 10 }}
                  />
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {skillProfile.skills.map((sk) => (
                      <Tooltip
                        key={sk.name}
                        title={`Learned from: ${sk.learned_from} (${sk.xp} XP)`}
                        arrow
                      >
                        <Chip
                          size="small"
                          label={`${sk.name} (Lv ${sk.level})`}
                          variant="outlined"
                          style={{
                            borderColor: 'var(--studio-border-strong)',
                            color: 'var(--studio-ink)',
                            background: 'var(--studio-accent-soft)',
                          }}
                        />
                      </Tooltip>
                    ))}
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 13, color: 'var(--studio-ink-muted)' }}>
                  Start a team huddle so {bp.name} can exchange creative skills with teammates.
                </div>
              )}
            </SectionBox>

            <SectionBox>
              <h4>Output files</h4>
              {agState?.output_files?.length ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {agState.output_files.map((f, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 13,
                        fontFamily: 'monospace',
                        background: 'var(--studio-surface-raised)',
                        padding: '7px 11px',
                        borderRadius: 8,
                      }}
                    >
                      <InsertDriveFileIcon fontSize="small" color="primary" />
                      <span>{f}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 13, color: 'var(--studio-ink-muted)' }}>
                  No active output artifacts recorded for this run.
                </div>
              )}
            </SectionBox>

            <SectionBox>
              <h4>Preview status</h4>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(['IDLE', 'WORKING', 'DONE', 'ERROR'] as AgentStatusType[]).map((s) => (
                  <Button
                    key={s}
                    size="small"
                    variant={status === s ? 'contained' : 'outlined'}
                    color={s === 'ERROR' ? 'error' : 'primary'}
                    onClick={() => {
                      studioSfx.play('tap')
                      triggerPreviewStatus(s)
                    }}
                  >
                    Set {s}
                  </Button>
                ))}
              </div>
            </SectionBox>

            <SectionBox>
              <h4>Recent activity</h4>
              {agState?.activity?.length ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {[...agState.activity]
                    .reverse()
                    .slice(0, 8)
                    .map((item, i) => (
                      <div
                        key={i}
                        style={{
                          fontSize: 13,
                          padding: '6px 0',
                          borderBottom: '1px solid var(--studio-border)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 12,
                        }}
                      >
                        <span>
                          <strong>[{item.status}]</strong> {item.summary}
                        </span>
                        <span style={{ color: 'var(--studio-ink-subtle)', fontSize: 12, whiteSpace: 'nowrap' }}>
                          {new Date(item.ts).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                </div>
              ) : (
                <div style={{ fontSize: 13, color: 'var(--studio-ink-muted)' }}>
                  Waiting for next milestone update.
                </div>
              )}
            </SectionBox>
          </ConsolePane>
        </BodyGrid>
      </Wrapper>
    </Backdrop>
  )
}
