export const ROLES = ['owner', 'admin', 'manager', 'editor', 'reviewer', 'analyst'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'org.read',
  'org.members.manage',
  'workspace.read',
  'workspace.create',
  'workspace.update',
  'brand.update',
  'kb.write',
  'kb.verify',
  'media.read',
  'media.upload',
  'media.archive',
  'social.manage',
  'ai.use',
  'ai.configure',
  'audit.read',
  'autopilot.control',
  'content.approve',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MATRIX: Record<Role, readonly Permission[] | '*'> = {
  owner: '*',
  // Admin has every permission; only an owner can create or change another owner.
  admin: PERMISSIONS,
  manager: [
    'org.read',
    'workspace.read',
    'workspace.create',
    'workspace.update',
    'brand.update',
    'kb.write',
    'kb.verify',
    'media.read',
    'media.upload',
    'media.archive',
    'social.manage',
    'ai.use',
    'audit.read',
    'autopilot.control',
    'content.approve',
  ],
  editor: ['org.read', 'workspace.read', 'kb.write', 'media.read', 'media.upload', 'ai.use'],
  reviewer: ['org.read', 'workspace.read', 'media.read', 'content.approve'],
  analyst: ['org.read', 'workspace.read', 'media.read', 'audit.read'],
};

export function can(role: Role, permission: Permission): boolean {
  const allowed = MATRIX[role];
  return allowed === '*' || allowed.includes(permission);
}

export function permissionsFor(role: Role): Permission[] {
  return PERMISSIONS.filter((p) => can(role, p));
}

/** A role may only grant roles at or below its own level. */
const LEVEL: Record<Role, number> = { owner: 6, admin: 5, manager: 4, editor: 3, reviewer: 2, analyst: 1 };
export function canAssignRole(actor: Role, target: Role): boolean {
  if (target === 'owner') return actor === 'owner';
  return LEVEL[actor] >= LEVEL[target] && can(actor, 'org.members.manage');
}

export function isRole(v: unknown): v is Role {
  return typeof v === 'string' && (ROLES as readonly string[]).includes(v);
}
