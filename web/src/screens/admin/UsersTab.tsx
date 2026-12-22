import { useState } from 'react'
import { PencilSimple, Plus, Trash } from '@phosphor-icons/react'
import { arrive, useNewIds } from '@/lib/motion'
import { stamp } from '@/lib/format'
import { useMe } from '@/lib/me'
import { useCreateUser, useDeleteUser, useUpdateUser, useUsers } from '@/lib/queries'
import type { User } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Confirm } from '@/components/kit/Confirm'
import { FormDialog } from '@/components/kit/FormDialog'
import { Failure, Field, Loading } from '@/components/kit/frame'
import { ServicePicker, namesOf, picked, servicesOf } from '@/components/kit/ServicePicker'
import { TabHead } from '@/components/kit/TabHead'
import { head, rowClick, th } from '@/components/kit/table'

export function UsersTab() {
  const users = useUsers()
  const freshUsers = useNewIds(users.data)
  const me = useMe()
  const [editing, setEditing] = useState<User | 'new' | null>(null)
  const [deleting, setDeleting] = useState<User | null>(null)
  const remove = useDeleteUser()
  return (
    <>
      <TabHead
        more={<p>Admins see every service and manage sediment. Readers read logs: of every service, or only of those they are limited to.</p>}
        action={
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus size={13} /> Add user
          </Button>
        }
      >
        Who may sign in, and what they may read.
      </TabHead>
      {users.isLoading && <Loading what="users" />}
      {users.isError && <Failure error={users.error} retry={() => users.refetch()} />}
      {users.data && (
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className={head}>
              <th className={th}>Email</th>
              <th className={th}>Role</th>
              <th className={th}>Reads</th>
              <th className={th}>Since</th>
              <th className="w-[72px]" />
            </tr>
          </thead>
          <tbody>
            {users.data.map((u, i) => (
              <tr key={u.id} {...arrive(i, freshUsers.has(u.id), 'group cursor-pointer border-b border-rule hover:bg-accent/40')} onClick={rowClick(() => setEditing(u))}>
                <td className="py-2 pr-4 text-foreground">{u.email}</td>
                <td className="py-2 pr-4 font-mono text-[12px]">{u.role}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{u.role === 'admin' || u.service_names.length === 0 ? 'every service' : u.service_names.join(', ')}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{stamp(u.created_at)}</td>
                <td className="py-1 text-right">
                  <Button variant="ghost" size="icon-sm" aria-label={`Edit ${u.email}`} onClick={() => setEditing(u)}>
                    <PencilSimple size={13} />
                  </Button>
                  {u.id !== me.id && (
                    <Button variant="ghost" size="icon-sm" aria-label={`Delete ${u.email}`} onClick={() => setDeleting(u)}>
                      <Trash size={13} />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editing && <UserDialog user={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <Confirm
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={`Delete ${deleting?.email}?`}
        description="They are signed out everywhere, and their personal tokens and connected apps stop working. Their logs stay."
        action="Delete"
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </>
  )
}

const ROLES: { id: User['role']; label: string; what: string }[] = [
  { id: 'reader', label: 'Reader', what: 'Reads logs and metrics' },
  { id: 'admin', label: 'Admin', what: 'Reads and manages everything' },
]

function UserDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const create = useCreateUser()
  const update = useUpdateUser()
  const me = useMe()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [changing, setChanging] = useState(!user)
  const [role, setRole] = useState<User['role']>(user?.role ?? 'reader')
  const [scope, setScope] = useState(() => servicesOf(user?.service_names ?? []))
  const services = role === 'admin' ? [] : namesOf(scope)
  const dirty = !!email || !!password || role !== (user?.role ?? 'reader') || namesOf(scope).join() !== (user?.service_names ?? []).join() || (scope !== null && !scope.length)
  return (
    <FormDialog
      title={user ? user.email : 'Add a user'}
      description={user ? undefined : 'They sign in with this email and password.'}
      dirty={dirty}
      ready={(role === 'admin' || picked(scope)) && (!!user || (!!email.trim() && !!password))}
      submit={user ? 'Save' : 'Add user'}
      onClose={onClose}
      onSubmit={async () => {
        if (user) await update.mutateAsync({ id: user.id, role, services, ...(password ? { password } : {}) })
        else await create.mutateAsync({ email: email.trim(), password, role, services })
        onClose()
      }}
    >
      {!user && (
        <Field label="Email">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </Field>
      )}
      {!user && (
        <Field label="Password" hint="At least 12 characters.">
          <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
      )}
      <fieldset>
        <legend className="mb-1.5 text-[12px] font-medium text-foreground">Role</legend>
        <div className="grid grid-cols-2 gap-2">
          {ROLES.map((r) => (
            <label key={r.id} className={cn('cursor-pointer rounded-xs border px-3 py-2 has-focus-visible:border-ring', role === r.id ? 'border-primary/60 bg-accent' : 'border-border hover:border-input')}>
              <input type="radio" name="role" className="sr-only" checked={role === r.id} onChange={() => setRole(r.id)} />
              <span className="block text-[12.5px] font-medium text-foreground">{r.label}</span>
              <span className="block text-[12px] text-muted-foreground">{r.what}</span>
            </label>
          ))}
        </div>
        {user?.id === me.id && role !== 'admin' && <p className="mt-1.5 text-[12px] text-warning">This is you: you lose access to Guard and Admin.</p>}
      </fieldset>
      {role === 'reader' && (
        <div>
          <span className="mb-1.5 block text-[12px] font-medium text-foreground">May read</span>
          <ServicePicker value={scope} onChange={setScope} every="Every service, those that come later too." />
        </div>
      )}
      {user &&
        (changing ? (
          <Field label="New password" hint="At least 12 characters. It signs them out everywhere.">
            <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          </Field>
        ) : (
          <Button type="button" variant="outline" size="sm" onClick={() => setChanging(true)}>
            Set a new password
          </Button>
        ))}
    </FormDialog>
  )
}
