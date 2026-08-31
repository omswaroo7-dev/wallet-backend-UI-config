import { create } from 'zustand';
import { majorToMinor } from '@/lib/money';

export interface BudgetCategoryPlan {
  id: string;
  name: string;
  match: string;
  color: string;
  limitMinor: number;
  currency: string;
}

export interface ContactPlan {
  id: string;
  name: string;
  targetMinor: number;
  currency: string;
  dueDate: string;
}

interface BudgetPlanState {
  categories: BudgetCategoryPlan[];
  contacts: ContactPlan[];
  setCategoryLimit(id: string, amountMajor: number, currency: string): void;
  addContact(input: { name: string; amountMajor: number; currency: string; dueDate: string }): void;
  removeContact(id: string): void;
}

const initialCategories: BudgetCategoryPlan[] = [
  { id: 'housing', name: 'Housing', match: 'housing', color: '#7CA9FF', limitMinor: 0, currency: 'USD' },
  { id: 'food', name: 'Food & Dining', match: 'dining', color: '#5ED6A0', limitMinor: 0, currency: 'USD' },
  { id: 'travel', name: 'Travel', match: 'travel', color: '#FFB66E', limitMinor: 0, currency: 'USD' },
  { id: 'utilities', name: 'Utilities', match: 'utilities', color: '#C18CFF', limitMinor: 0, currency: 'USD' },
  { id: 'shopping', name: 'Shopping', match: 'shopping', color: '#FF7DA8', limitMinor: 0, currency: 'USD' },
  { id: 'other', name: 'Other', match: 'other', color: '#A9B3C7', limitMinor: 0, currency: 'USD' },
];

export const useBudgetPlanStore = create<BudgetPlanState>((set) => ({
  categories: initialCategories,
  contacts: [],
  setCategoryLimit(id, amountMajor, currency) {
    const safe = Number.isFinite(amountMajor) && amountMajor >= 0 ? majorToMinor(amountMajor, currency) : 0;
    set((state) => ({ categories: state.categories.map((category) => category.id === id ? { ...category, limitMinor: safe, currency } : category) }));
  },
  addContact(input) {
    const name = input.name.trim().slice(0, 80);
    if (!name || !Number.isFinite(input.amountMajor) || input.amountMajor <= 0) return;
    const item: ContactPlan = { id: `plan_${crypto.randomUUID()}`, name, targetMinor: majorToMinor(input.amountMajor, input.currency), currency: input.currency, dueDate: input.dueDate };
    set((state) => ({ contacts: [...state.contacts, item].slice(0, 100) }));
  },
  removeContact(id) { set((state) => ({ contacts: state.contacts.filter((contact) => contact.id !== id) })); },
}));
