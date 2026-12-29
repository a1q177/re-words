import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { selectOptions } from '../src/selectOptions.ts'

test('glass choices preserve all, implicit and numeric values like the native selector',()=>{
  const {byValue,groups}=selectOptions([
    h('option',{value:''},'全部章节'),
    h('option',null,'四级'),
    h('optgroup',{label:'单元',disabled:true},h('option',{value:0},'U',1,' 全部')),
  ])
  assert.equal(byValue.get('')?.text,'全部章节')
  assert.equal(byValue.get('四级')?.text,'四级')
  assert.equal(byValue.get('0')?.text,'U1 全部')
  assert.equal(groups.get('单元')?.[0].disabled,true)
})

test('matching accepts group names, displayed text and explicit chapter codes',()=>{
  const {filter}=selectOptions(h('optgroup',{label:'小节'},
    h('option',{value:'U2L1','data-search':'U2 · Lesson 1 U2L1'},'U2 · Lesson 1')))
  for(const query of ['小节','lesson','u2l1','  '])assert.equal(filter({value:'U2L1'},query),true)
  assert.equal(filter({value:'U2L1'},'u3'),false)
})

test('page search ignores the internal index and the total number of pages',()=>{
  const {filter,byValue}=selectOptions(Array.from({length:20},(_,i)=>
    h('option',{value:i,'data-search':String(i+1)},'第 ',i+1,' / 20 页')))
  const pages=(query:string)=>[...byValue.values()].filter(item=>filter(item,query)).map(item=>item.text)
  assert.deepEqual(pages('17'),['第 17 / 20 页'])
  assert.deepEqual(pages('20'),['第 20 / 20 页'])
  assert.deepEqual(pages('21'),[])
})
