// A component type through an alias (Mention's `UserNameComponent: React.ComponentType<P>`):
// what is given may be `memo(…)`, an object, never called.
import type React from 'react';

export interface NameProps {
  name: string;
}
export type NameComponent = React.ComponentType<NameProps>;
