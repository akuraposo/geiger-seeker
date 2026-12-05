import React from 'react'
import { View } from 'react-native'
import Svg, { Circle, Line, Polyline } from 'react-native-svg'
import { GEIGER } from '@/constants/geiger-theme'

interface SparklineProps {
  values: number[]
  width?: number
  height?: number
  strokeColor?: string
}

export function Sparkline({ values, width = 104, height = 38, strokeColor }: SparklineProps) {
  const safeW = Math.max(24, width)
  const safeH = Math.max(16, height)
  const clean = values.filter((v) => Number.isFinite(v) && v > 0)
  const series = clean.length >= 2 ? clean : [1, 1]
  const min = Math.min(...series)
  const max = Math.max(...series)
  const span = max - min || 1
  const padX = 4
  const padY = 5
  const innerW = safeW - padX * 2
  const innerH = safeH - padY * 2

  const isUp = series[series.length - 1] >= series[0]
  const color = strokeColor ?? (isUp ? GEIGER.ledClean : GEIGER.ledHazard)

  const coords = series.map((val, idx) => {
    const x = padX + (idx / Math.max(1, series.length - 1)) * innerW
    const y = padY + (1 - (val - min) / span) * innerH
    return { x, y }
  })

  const pointsAttr = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')
  const last = coords[coords.length - 1]

  return (
    <View style={{ width: safeW, height: safeH }}>
      <Svg width={safeW} height={safeH} viewBox={`0 0 ${safeW} ${safeH}`}>
        <Line
          x1={padX}
          y1={safeH - padY}
          x2={safeW - padX}
          y2={safeH - padY}
          stroke={GEIGER.borderOled}
          strokeWidth={1}
          strokeDasharray="2 3"
        />
        <Polyline
          points={pointsAttr}
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {last ? <Circle cx={last.x} cy={last.y} r={3} fill={color} /> : null}
      </Svg>
    </View>
  )
}
