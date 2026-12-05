import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/service";
import { portfolioFor } from "@/lib/portfolio/service";

export default async function HistoryRedirectPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const portfolio = await portfolioFor(user.id);
  redirect(portfolio ? `/portfolios/${portfolio.id}` : "/");
}
