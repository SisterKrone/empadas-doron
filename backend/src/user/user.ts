export const userRoles = ['manager', 'employee'] as const;

export type UserRole = (typeof userRoles)[number];

export interface UserIdentity {
  id: number;
  username: string;
}

export interface User extends UserIdentity {
  role: UserRole;
  active: boolean;
  mustChangePassword: boolean;
}

export interface UserWithTemporaryPassword {
  user: User;
  temporaryPassword: string;
}

export interface UserRow extends UserIdentity {
  role: UserRole;
  active: boolean;
  must_change_password: boolean;
}

export const userColumns: string =
  'id, username, role, active, must_change_password';

// O LEFT JOIN com users u preserva operações anteriores à migração de autoria.
export const userIdentitySql: string = `CASE WHEN u.id IS NULL THEN NULL ELSE jsonb_build_object('id', u.id, 'username', u.username) END`;

export function presentUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    active: row.active,
    mustChangePassword: row.must_change_password,
  };
}
