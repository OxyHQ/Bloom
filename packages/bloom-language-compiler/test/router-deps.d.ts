// The Bloom router's tab pager (stdlib/Bloom/router.ts), which this package does not install:
// what the router names of it, for the typecheck of its test (test/stdlib-router.test.tsx mocks it).
declare module 'react-native-pager-view' {
  import { Component } from 'react';
  export default class PagerView extends Component<Record<string, unknown>> {
    setPage(index: number): void;
  }
}
