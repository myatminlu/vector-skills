const fs = require('node:fs'), path = require('node:path'), rootDir = path.resolve(__dirname, '..'); // the folder of the app, a copy of it
const find = (file) => { try { return require.resolve(file, { paths: [rootDir] }); } catch {} };
process.env.RNTL_SKIP_AUTO_CLEANUP = 'true'; // walk.js loads the testing library inside a test and cleans up itself
if (!fs.readdirSync(rootDir).some((file) => /^(babel\.config\.|\.babelrc)/.test(file))) // before SDK 58 jest-expo/ios and /android compile nothing without it
  fs.writeFileSync(`${rootDir}/babel.config.js`, "module.exports = { presets: [require.resolve('babel-preset-expo', { paths: [require.resolve('expo/package.json')] })] };\n");
try { require(find('@expo/env')).load(rootDir, { silent: true }); } catch {} // .env, for EXPO_PUBLIC_...
let uxApp = {}; // app.json or app.config.ts, for Constants.expoConfig
try { uxApp = require(find('expo/config')).getConfig(rootDir, { skipSDKVersionRequirement: true }).exp; } catch (error) { console.warn(`The config of the app was not read: ${error.message}`); }
const setupFiles = ['phone.js', 'packages.js'].map((file) => path.join(__dirname, file)).filter(fs.existsSync); // the last one need not be there
module.exports = {
  rootDir, testTimeout: 300000, // the first run compiles the app inside the first walk
  projects: ['ios', 'android'].map((os) => ({
    rootDir, preset: `jest-expo/${os}`, testMatch: [`${__dirname}/**/*.test.[jt]s?(x)`], setupFiles,
    modulePaths: [path.join(path.dirname(find('expo/package.json')), 'node_modules')], // parts of Expo that npm did not put at the top
    transformIgnorePatterns: [], // compile the packages too, some come as ES modules only
    snapshotResolver: undefined, // with the one of jest-expo a run of both systems ends in an error
    resolver: find('react-native-reanimated/jest/resolver') ?? find('react-native-worklets/jest/resolver'),
    moduleNameMapper: { '\\.(png|jpe?g|gif|webp|avif|heic|ttf|otf|woff2?|mp3|wav|m4a|mp4|mov|lottie|css)$': `${__dirname}/asset.js`, '\\.svg$': `${__dirname}/svg.js` },
    globals: { uxApp, uxSetup: [...require(`jest-expo/${os}/jest-preset`).setupFiles, ...setupFiles] }, // walk.js runs them again for every start of the app
  })),
};
