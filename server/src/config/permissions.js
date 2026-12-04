// Central RBAC matrix. Permission strings are "<resource>:<action>".
export const ROLES = [
  'admin',
  'doctor',
  'nurse',
  'receptionist',
  'pharmacist',
  'lab_technician',
  'accountant',
  'patient',
];

const clinicalRead = ['patients:read', 'appointments:read', 'encounters:read', 'prescriptions:read', 'lab:read', 'wards:read', 'admissions:read', 'pharmacy:read'];

export const ROLE_PERMISSIONS = {
  admin: ['*'],
  doctor: [
    ...clinicalRead,
    'patients:write',
    'appointments:write',
    'encounters:write',
    'prescriptions:write',
    'lab:order',
    'admissions:write',
    'dashboard:read',
    'doctors:read',
  ],
  nurse: [
    ...clinicalRead,
    'patients:write',
    'encounters:write',
    'lab:collect',
    'admissions:write',
    'wards:write',
    'dashboard:read',
    'doctors:read',
  ],
  receptionist: [
    'patients:read',
    'patients:write',
    'appointments:read',
    'appointments:write',
    'wards:read',
    'admissions:read',
    'admissions:write',
    'billing:read',
    'billing:write',
    'dashboard:read',
    'doctors:read',
  ],
  pharmacist: [
    'patients:read',
    'pharmacy:read',
    'pharmacy:write',
    'prescriptions:read',
    'prescriptions:dispense',
    'dashboard:read',
  ],
  lab_technician: [
    'patients:read',
    'lab:read',
    'lab:collect',
    'lab:write',
    'dashboard:read',
  ],
  accountant: [
    'patients:read',
    'billing:read',
    'billing:write',
    'billing:void',
    'reports:read',
    'dashboard:read',
  ],
  patient: ['portal:read', 'appointments:read', 'appointments:book', 'billing:read', 'lab:read', 'prescriptions:read', 'doctors:read'],
};

export function permissionsFor(role) {
  return ROLE_PERMISSIONS[role] || [];
}

export function hasPermission(role, permission) {
  const perms = permissionsFor(role);
  return perms.includes('*') || perms.includes(permission);
}
