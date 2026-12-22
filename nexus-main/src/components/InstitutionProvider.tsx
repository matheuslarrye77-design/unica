import { restoreProfilePhoto } from '@/lib/appearance';
import { loadInstitution } from '@/lib/institution';
import { actor } from '@/lib/session';
import { useEffect, type FC, type ReactNode } from 'react';

export const InstitutionProvider: FC<{ children: ReactNode }> = ({ children }) => {
  useEffect(() => {
    void loadInstitution();
    void restoreProfilePhoto(actor().id);
  }, []);
  return children;
};
