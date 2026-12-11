import React from 'react'
import styled from 'styled-components'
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

const AVATAR_IMG: Record<string, string> = {
  adam: AdamImg,
  ash: AshImg,
  lucy: LucyImg,
  nancy: NancyImg,
}

const Backdrop = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  padding: 24px 64px;
  z-index: 30;
  background: rgba(10, 12, 20, 0.52);
  backdrop-filter: blur(4px);
`

const Wrapper = styled.div`
  width: 100%;
  max-width: 1040px;
  height: 100%;
  margin: 0 auto;
  background: #222639;
  border-radius: 16px;
  padding: 22px 26px;
  color: #eee;
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 16px;
  box-shadow: 0px 10px 30px #0000008f;
  border: 1px solid rgba(245, 184, 100, 0.3);

  .close {
    position: absolute;
    top: 12px;
    right: 12px;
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
  background: #1a1d2e;
  border-radius: 14px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
  border: 1px solid rgba(255, 255, 255, 0.08);

  .sprite-box {
    width: 112px;
    height: 140px;
    background: #dbdbe0;
    border-radius: 10px;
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
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
  padding-right: 4px;
`

const SectionBox = styled.div`
  background: #1a1d2e;
  border-radius: 12px;
  padding: 14px 16px;
  border: 1px solid rgba(255, 255, 255, 0.07);

  h4 {
    margin: 0 0 8px 0;
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #9aa3c2;
  }
`

export default function ComputerDialog() {
  const dispatch = useAppDispatch()
  const selectedId = useAppSelector((state) => state.computer.selectedAgentId)
  const officeState = useAppSelector((state) => state.studio.officeState)
  const skillsDoc = useAppSelector((state) => state.studio.skillsDoc)
  const activeHuddle = useAppSelector((state) => state.studio.activeHuddle)
  const huddlePending = useAppSelector((state) => state.studio.huddleRequestPending)

  const bp = AGENT_BLUEPRINTS[selectedId] || AGENT_BLUEPRINTS.elena
  const agState = officeState.agents[bp.id]
  const skillProfile = skillsDoc?.agents?.[bp.id]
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
    <Backdrop>
      <Wrapper>
        <IconButton
          aria-label="close dialog"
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
                color={id === bp.id ? 'secondary' : 'primary'}
                onClick={() => dispatch(setSelectedAgentId(id))}
              >
                {itemBp.name} ({st})
              </Button>
            )
          })}
        </AgentTabs>

        <BodyGrid>
          {/* SkyOffice Pixel Avatar Card */}
          <ProfileCard>
            <div className="sprite-box">
              <img src={AVATAR_IMG[bp.texture]} alt={bp.name} />
            </div>
            <div>
              <h3 style={{ margin: '4px 0 2px', fontSize: 20 }}>{bp.name}</h3>
              <div style={{ fontSize: 13, color: '#b5bdd9' }}>{bp.title}</div>
              <div style={{ fontSize: 12, color: '#42eacb', marginTop: 3 }}>{bp.zone}</div>
            </div>
            <Chip label={status} color={statusColor as any} size="small" />

            <Button
              variant="outlined"
              color="secondary"
              size="small"
              startIcon={<NearMeIcon />}
              fullWidth
              onClick={() => {
                const game = phaserGame.scene.keys.game as Game
                dispatch(closeComputerDialog())
                game?.teleportToAgent(bp.id)
              }}
            >
              Walk to Room
            </Button>

            <Button
              variant="contained"
              color="primary"
              size="small"
              startIcon={<GroupsIcon />}
              fullWidth
              disabled={huddlePending || Boolean(activeHuddle)}
              onClick={startAgentHuddle}
            >
              {activeHuddle ? 'Huddle In Progress' : `Huddle with ${bp.name}`}
            </Button>
          </ProfileCard>

          {/* Live Agent Telemetry & Controls */}
          <ConsolePane>
            <SectionBox>
              <h4>Live Workstation Task</h4>
              <div style={{ fontSize: 15, fontWeight: 500, marginBottom: 10 }}>
                {agState?.task_summary}
              </div>
              {agState?.progress_pct != null && (
                <div>
                  <LinearProgress
                    variant="determinate"
                    value={Math.min(100, Math.max(0, agState.progress_pct))}
                    color="secondary"
                    style={{ height: 8, borderRadius: 4 }}
                  />
                  <div style={{ fontSize: 12, color: '#9aa3c2', marginTop: 4 }}>
                    Progress: {Math.round(agState.progress_pct)}%
                    {agState.current_project ? ` · Project: ${agState.current_project}` : ''}
                  </div>
                </div>
              )}
            </SectionBox>

            {agState?.last_error && (
              <Alert severity="error" variant="outlined">
                <strong>Error Log:</strong> {agState.last_error}
              </Alert>
            )}

            <SectionBox>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                }}
              >
                <h4 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <AutoAwesomeIcon style={{ fontSize: 15, color: '#f5b864' }} />
                  <span>Agent Skills &amp; Peer Learning</span>
                </h4>
                {skillProfile && (
                  <span style={{ fontSize: 12, color: '#f5b864', fontWeight: 700 }}>
                    Level {skillProfile.level} · {skillProfile.xp} XP · {skillProfile.discussions_count}{' '}
                    huddles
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
                        title={`Learned from: ${sk.learned_from} · Skill XP: ${sk.xp}`}
                        arrow
                      >
                        <Chip
                          size="small"
                          label={`${sk.name} · Lv.${sk.level}`}
                          variant="outlined"
                          style={{
                            borderColor: 'rgba(245, 184, 100, 0.45)',
                            color: '#ffe8c2',
                            background: 'rgba(245, 184, 100, 0.08)',
                          }}
                        />
                      </Tooltip>
                    ))}
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 13, color: '#9aa3c2' }}>
                  Start a team huddle so {bp.name} can exchange creative skills with teammates.
                </div>
              )}
            </SectionBox>

            <SectionBox>
              <h4>Current Output Files</h4>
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
                        background: '#252a40',
                        padding: '6px 10px',
                        borderRadius: 6,
                      }}
                    >
                      <InsertDriveFileIcon fontSize="small" color="secondary" />
                      <span>{f}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 13, color: '#8c95b5' }}>
                  No active output artifacts recorded for this run.
                </div>
              )}
            </SectionBox>

            <SectionBox>
              <h4>Test Agent State</h4>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(['IDLE', 'WORKING', 'DONE', 'ERROR'] as AgentStatusType[]).map((s) => (
                  <Button
                    key={s}
                    size="small"
                    variant={status === s ? 'contained' : 'outlined'}
                    color={s === 'ERROR' ? 'error' : 'secondary'}
                    onClick={() => triggerPreviewStatus(s)}
                  >
                    Set {s}
                  </Button>
                ))}
              </div>
            </SectionBox>

            <SectionBox>
              <h4>Recent Activity Log</h4>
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
                          padding: '5px 0',
                          borderBottom: '1px solid rgba(255,255,255,0.06)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 12,
                        }}
                      >
                        <span>
                          <strong>[{item.status}]</strong> {item.summary}
                        </span>
                        <span style={{ color: '#8c95b5', fontSize: 12, whiteSpace: 'nowrap' }}>
                          {new Date(item.ts).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                </div>
              ) : (
                <div style={{ fontSize: 13, color: '#8c95b5' }}>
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
