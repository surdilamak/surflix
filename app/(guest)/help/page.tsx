/**
 * /help (IA stage 2): Help & contact lives in My Surflix › Settings & help. 307 for now (plan §4),
 * 308 at cleanup.
 */
import { redirect } from 'next/navigation';

export default function HelpPage() {
  redirect('/me/settings#help');
}
