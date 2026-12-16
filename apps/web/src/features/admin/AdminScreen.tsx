// Admin routes by path: /admin/users, /admin/instance.
import { useLocation } from '@tanstack/react-router';
import { AdminLayout } from './AdminLayout.tsx';
import { UsersPage } from './Users.tsx';
import { InstancePage } from './Instance.tsx';

export default function AdminScreen() {
  const { pathname } = useLocation();
  const isInstance = pathname.startsWith('/admin/instance');

  return (
    <AdminLayout active={isInstance ? 'instance' : 'users'} page={isInstance ? <InstancePage /> : <UsersPage />} />
  );
}