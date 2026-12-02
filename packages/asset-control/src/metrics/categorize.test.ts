import { describe, expect, it } from 'vitest'
import { categorizeMetric, groupMetricsByCategory } from './categorize.js'

describe('categorizeMetric', () => {
  it('classifies config/limit metrics', () => {
    expect(categorizeMetric('inverter.config.max_in_ampere')).toBe('config')
    expect(categorizeMetric('inverter.max_in_ampere')).toBe('config')
    expect(categorizeMetric('energy.battery.rated_capacity_kwh')).toBe('config')
    expect(categorizeMetric('motor.max_current_a')).toBe('config')
  })

  it('classifies physical control/drive metrics', () => {
    expect(categorizeMetric('robot.drive.speed_mps')).toBe('control')
    expect(categorizeMetric('robot.arm.joint_1_deg')).toBe('control')
    expect(categorizeMetric('controller.axis.1')).toBe('control')
    expect(categorizeMetric('robot.motor.rpm')).toBe('control')
  })

  it('classifies other telemetry', () => {
    expect(categorizeMetric('energy.battery.pack.soc_pct')).toBe('other')
    expect(categorizeMetric('host.cpu.load_pct')).toBe('other')
  })

  it('ignores label sets and component suffixes', () => {
    expect(categorizeMetric('inverter.max_in_ampere{phase="a"}')).toBe('config')
    expect(categorizeMetric('robot.drive.speed_mps@host')).toBe('control')
  })
})

describe('groupMetricsByCategory', () => {
  it('groups entries into control/config/other', () => {
    const groups = groupMetricsByCategory([
      ['robot.drive.speed_mps', 1],
      ['inverter.max_in_ampere', 16],
      ['energy.battery.pack.soc_pct', 80],
    ])
    expect(groups.control.map((e) => e[0])).toEqual(['robot.drive.speed_mps'])
    expect(groups.config.map((e) => e[0])).toEqual(['inverter.max_in_ampere'])
    expect(groups.other.map((e) => e[0])).toEqual(['energy.battery.pack.soc_pct'])
  })
})
