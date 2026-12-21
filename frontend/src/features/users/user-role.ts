import type { UserRole } from '../../api/types';

export function userRoleLabel(role: UserRole): string {
  return role === 'manager' ? 'Gerência' : 'Funcionário';
}
