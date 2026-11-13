import { InterestsPage } from "@/components/brief/InterestsPage";
import { NewsInterests } from "@/components/personal/NewsInterests";

export default function Page() {
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <InterestsPage />
      <NewsInterests />
    </div>
  );
}
