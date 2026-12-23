/** zod compile ses validateurs avec `new Function` : désactivé pour permettre une CSP sans `unsafe-eval`. */
import { z } from "zod";
z.config({ jitless: true });
