// A stand-in upstream Metro worker with no `getCacheKey`, as NativeWind's `react-native-css`
// transformer is: it exports `transform` alone.
module.exports = {
  transform: async (_config, _projectRoot, filename, data) => ({
    filename,
    output: [
      { type: 'js/module', data: { code: data.toString('utf8'), map: [], functionMap: {} } },
    ],
  }),
};
