import type { Role } from '../types'

export type Perm =
  | 'inbound.plan' | 'inbound.receive' | 'inbound.putaway' | 'order.plan' | 'order.allocate' | 'order.pick' | 'order.pack' | 'order.ship'
  | 'stock.transfer' | 'qa.hold' | 'qa.release' | 'stock.scrap' | 'count.do' | 'count.approve' | 'master.edit' | 'loc.maintenance' | 'fault.manage' | 'system.admin'

const MAP: Record<Perm, Role[]> = {
  'inbound.plan': ['MANAGER', 'STOREKEEPER'],
  'inbound.receive': ['MANAGER', 'STOREKEEPER', 'QA'],
  'inbound.putaway': ['MANAGER', 'STOREKEEPER'],
  'order.plan': ['MANAGER', 'STOREKEEPER'],
  'order.allocate': ['MANAGER', 'STOREKEEPER'],
  'order.pick': ['MANAGER', 'STOREKEEPER', 'PICKER'],
  'order.pack': ['MANAGER', 'STOREKEEPER', 'PICKER'],
  'order.ship': ['MANAGER', 'STOREKEEPER'],
  'stock.transfer': ['MANAGER', 'STOREKEEPER'],
  'qa.hold': ['MANAGER', 'STOREKEEPER', 'QA'],
  'qa.release': ['MANAGER', 'QA'],
  'stock.scrap': ['MANAGER'],
  'count.do': ['MANAGER', 'STOREKEEPER', 'PICKER'],
  'count.approve': ['MANAGER'],
  'master.edit': ['MANAGER'],
  'loc.maintenance': ['MANAGER', 'STOREKEEPER'],
  'fault.manage': ['MANAGER', 'STOREKEEPER'],
  'system.admin': ['MANAGER'],
}
export const can = (role: Role, perm: Perm) => MAP[perm].includes(role)
export const allowedRoles = (perm: Perm) => MAP[perm]
