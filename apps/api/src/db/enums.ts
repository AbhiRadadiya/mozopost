import { z } from 'zod';

// This file contains shared Zod schemas that automatically map common 
// frontend and third-party values (like 'Prepaid', 'COD') 
// into their exact corresponding lowercase database enum values.

export const ZPaymentMode = z
  .enum(['PREPAID', 'COD', 'prepaid', 'cod', 'Prepaid', 'Cod'])
  .transform(v => v.toLowerCase() as 'prepaid' | 'cod');
