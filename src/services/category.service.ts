import { api } from "@/lib/api-client";
import { mockStore } from "@/services/mock/store";
import type { Category } from "@/types";

export const categoryService = {
  async getCategories(): Promise<Category[]> {
    const categories = await api.get<Category[]>("/categories", { skipAuth: true });
    mockStore.set({ categories });
    return categories;
  },

  async getCategoryById(id: string): Promise<Category> {
    return api.get<Category>(`/categories/${id}`, { skipAuth: true });
  },

  async createCategory(input: { name: string; description: string }): Promise<Category> {
    const category = await api.post<Category>("/categories", input);
    mockStore.update((s) => s.categories.push(category));
    return category;
  },
};
