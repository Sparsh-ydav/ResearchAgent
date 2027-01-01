import Link from "@/components/link";
import { Avatar } from "@/components/site/avatar";

/** Someone's disc and name, leading to their profile. For member lists and logs. */
export function PersonLink({ id, name, className = "" }: { id: string; name: string; className?: string }) {
  return (
    <Link href={`/people/${id}`} prefetch={false} className={`person-link ${className}`}>
      <Avatar id={id} size={28} />
      <span>{name}</span>
    </Link>
  );
}
