import HomePage from "@/components/site/home";
import { signInRequired } from "@/lib/auth-mode";

export default function Page() {
  return <HomePage allowGuests={!signInRequired()} />;
}
