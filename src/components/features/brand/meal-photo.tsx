import Image from "next/image";
import { Beef, Milk, PackageOpen } from "lucide-react";
export function MealPhoto({
  meal,
  illustration,
  sizes = "(max-width: 639px) 48vw, 310px",
}: {
  meal: { title: string; image_url?: string | null; food_category: string };
  illustration: string;
  sizes?: string;
}) {
  const kind = /kue|jajan|klepon|pastry|dessert|snack/i.test(meal.title)
    ? "cakes"
    : meal.food_category === "bakery" || /roti|bread|croissant/i.test(meal.title)
      ? "bread"
      : meal.food_category === "produce" || /buah|apel|sayur|fruit/i.test(meal.title)
        ? "fruit"
        : "rice";
  const Icon =
    meal.food_category === "protein" || /rendang|daging|steak/i.test(meal.title)
      ? Beef
      : meal.food_category === "dairy"
        ? Milk
        : meal.food_category === "packaged"
          ? PackageOpen
          : null;
  if (!meal.image_url && Icon)
    return (
      <div className="pr-category">
        <Icon aria-hidden strokeWidth={1.4} />
      </div>
    );
  return (
    <>
      <Image
        src={meal.image_url || "/brand/" + kind + ".webp"}
        unoptimized={Boolean(meal.image_url)}
        alt=""
        fill
        sizes={sizes}
        className="object-cover"
      />
      {!meal.image_url && illustration && <small className="pr-illustration">{illustration}</small>}
    </>
  );
}
