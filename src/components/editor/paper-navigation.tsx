"use client";
import { createContext } from "react";
import type { PaperTarget } from "@/lib/editor/paper-targets";

export const PaperNavigation = createContext<PaperTarget | null>(null);
