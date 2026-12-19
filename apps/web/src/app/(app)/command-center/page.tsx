import { redirect } from 'next/navigation';

/** Old address. System health and the emergency stop now live in Settings. */
export default function CommandCenter() {
  redirect('/overview');
}
