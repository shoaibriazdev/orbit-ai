export const ROLES = ['owner', 'admin', 'manager', 'editor', 'designer', 'video_editor', 'reviewer', 'client', 'analyst'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_INFO: Record<Role, { label: string; summary: string }> = {
  owner: { label: 'Super Admin', summary: 'Everything, including other owners' },
  admin: { label: 'Company Admin', summary: 'Runs the companies they are given' },
  manager: { label: 'Social Media Manager', summary: 'Plans, approves and schedules content' },
  editor: { label: 'Content Creator', summary: 'Writes posts and creates designs' },
  designer: { label: 'Graphic Designer', summary: 'Images, carousels and media' },
  video_editor: { label: 'Video Editor', summary: 'Video and media files' },
  reviewer: { label: 'Reviewer', summary: 'Approves or rejects content' },
  client: { label: 'Client', summary: 'Sees and approves their own company only' },
  analyst: { label: 'Viewer', summary: 'Can look, cannot change' },
};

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
  'content.read',
  'content.write',
  'content.approve',
  'content.verify',
  'content.schedule',
  'design.write',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const READ: Permission[] = ['org.read', 'workspace.read', 'media.read', 'content.read'];

const MATRIX: Record<Role, readonly Permission[] | '*'> = {
  owner: '*',
  // Admin has every permission; only an owner can create or change another owner.
  admin: PERMISSIONS,
  manager: [
    ...READ, 'workspace.create', 'workspace.update', 'brand.update', 'kb.write', 'kb.verify', 'media.upload', 'media.archive',
    'social.manage', 'ai.use', 'audit.read', 'autopilot.control', 'content.write', 'content.approve', 'content.verify', 'content.schedule', 'design.write',
  ],
  editor: [...READ, 'kb.write', 'media.upload', 'ai.use', 'content.write', 'design.write'],
  designer: [...READ, 'media.upload', 'ai.use', 'content.write', 'design.write'],
  video_editor: [...READ, 'media.upload', 'ai.use', 'content.write'],
  reviewer: [...READ, 'content.approve', 'content.verify'],
  client: [...READ, 'content.approve'],
  analyst: [...READ, 'audit.read'],
};

/** Organisation-wide rights that make no sense for someone limited to chosen companies. */
export const ORG_WIDE_ONLY: readonly Permission[] = ['org.members.manage', 'workspace.create', 'ai.configure', 'audit.read', 'autopilot.control'];

export function can(role: Role, permission: Permission, scoped = false): boolean {
  if (scoped && ORG_WIDE_ONLY.includes(permission)) return false;
  const allowed = MATRIX[role];
  return allowed === '*' || allowed.includes(permission);
}

export function permissionsFor(role: Role, scoped = false): Permission[] {
  return PERMISSIONS.filter((p) => can(role, p, scoped));
}

/** A role may only grant roles at or below its own level. */
const LEVEL: Record<Role, number> = { owner: 6, admin: 5, manager: 4, editor: 3, designer: 3, video_editor: 3, reviewer: 2, client: 1, analyst: 1 };
export function canAssignRole(actor: Role, target: Role): boolean {
  if (target === 'owner') return actor === 'owner';
  return LEVEL[actor] >= LEVEL[target] && can(actor, 'org.members.manage');
}

export function isRole(v: unknown): v is Role {
  return typeof v === 'string' && (ROLES as readonly string[]).includes(v);
}
