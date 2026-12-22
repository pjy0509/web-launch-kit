import typescript from '@rollup/plugin-typescript'
import json from '@rollup/plugin-json'
import terser from '@rollup/plugin-terser'
import dts from 'rollup-plugin-dts'
import resolve from '@rollup/plugin-node-resolve'
import path from 'path'

const input = 'index.ts'
const jsOutBase = 'dist/launch-kit.'
// The same types twice: TypeScript reads a `.d.ts` in this `type: module` package as ESM, so `require` needs its own `.d.cts`.
const dtsOutFiles = ['dist/index.d.ts', 'dist/index.d.cts']
const umdName = 'LaunchKit'

const formats = [
	{format: 'es', extension: 'mjs', minExtension: 'min.mjs'},
	{format: 'cjs', extension: 'cjs', minExtension: 'min.cjs', exports: 'named'},
	{format: 'umd', extension: 'umd.js', minExtension: 'umd.min.js', exports: 'named'},
]

const jsBundles = formats.map((fmt) => {
	const outputs = [
		{
			file: jsOutBase + fmt.extension,
			format: fmt.format,
			exports: fmt.exports,
			name: umdName,
			sourcemap: true,
		},
	]
	
	if (fmt.minExtension) {
		outputs.push({
			file: jsOutBase + fmt.minExtension,
			format: fmt.format,
			exports: fmt.exports,
			name: umdName,
			sourcemap: true,
			plugins: [terser({compress: {drop_debugger: false}})],
		})
	}
	
	return {
		input,
		plugins: [
			resolve(),
			typescript({tsconfig: './tsconfig.json'}),
			json(),
		],
		output: outputs,
	}
})

const dtsBundle = {
	input,
	plugins: [resolve(), dts({compilerOptions: {removeComments: false}})],
	output: dtsOutFiles.map((file) => ({
		file: path.resolve(file),
		format: 'es',
	})),
}

export default [...jsBundles, dtsBundle]
