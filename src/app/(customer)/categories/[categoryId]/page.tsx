"use client";

import { useParams } from "next/navigation";
import { ProductGrid } from "@/components/customer/product-grid";
import { ErrorState } from "@/components/shared/error-state";
import { useStoreSnapshot } from "@/hooks/use-async";

export default function CustomerCategoryDetailPage() {
  const { categoryId } = useParams<{ categoryId: string }>();
  const store = useStoreSnapshot();
  const category = store.categories.find((item) => item.id === categoryId || item.slug === categoryId);
  if (!category) return <div className="page-wrap py-10"><ErrorState message="We couldn't find that category." /></div>;

  return (
    <div className="page-wrap py-8">
      <h1 className="font-display text-3xl font-semibold">{category.name}</h1>
      <p className="mt-1 text-muted-foreground">{category.description}</p>
      <div className="mt-6">
        <ProductGrid
          filters={{ categoryId: category.id }}
          showShop
          empty={{ title: "Nothing here yet", description: "Products in this category will appear as shops list them.", action: { label: "Browse shops", href: "/shops" } }}
        />
      </div>
    </div>
  );
}
