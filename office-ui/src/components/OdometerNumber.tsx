import React from 'react'
import styled, { keyframes } from 'styled-components'

const digitEnter = keyframes`
  from {
    opacity: 0;
    transform: translateY(45%);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
`

const NumberShell = styled.span`
  display: inline-flex;
  align-items: baseline;
  overflow: hidden;
  font-variant-numeric: tabular-nums;
  line-height: 1.15;
`

const AnimatedValue = styled.span`
  display: inline-block;
  animation: ${digitEnter} 220ms var(--ease-enter) both;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`

interface Props {
  value: string | number
  prefix?: string
  suffix?: string
}

export default function OdometerNumber({ value, prefix = '', suffix = '' }: Props) {
  const display = `${prefix}${value}${suffix}`
  return (
    <NumberShell>
      <AnimatedValue key={display}>{display}</AnimatedValue>
    </NumberShell>
  )
}
